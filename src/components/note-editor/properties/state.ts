/**
 * Whether the properties show as rows or as text, and the place for the rows,
 * which React fills (`PropertyRows.tsx`). The rows stand in place of the text,
 * which stays as it is in the note.
 *
 * They are text when somebody asked for it, when they cannot be read for sure,
 * while the search shows something in them, and while one writes in them: rows
 * do not come under the cursor.
 */
import {
  type EditorState,
  type Extension,
  type Range,
  StateEffect,
  StateField,
  type Transaction,
} from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from '@codemirror/view'
import i18n from '@/i18n/config'
import { host } from '../host'
import { activeOf, activeRanges, isActive } from '../preview/active'
import { Watched } from '../watched'
import { propertiesOf, type Top } from './read'

/** Shows the text of the properties, or the rows again. */
export const showText = StateEffect.define<boolean>()
/** The row for a new property is there, asked for in a menu or by typing `---`
 *  in the first line; false when that is over. */
export const setAdding = StateEffect.define<false | 'menu' | 'dashes'>()

export interface Shown {
  /** None: the note has no properties, or shows them as text. */
  top: Top | null
  isAdding: false | 'menu' | 'dashes'
}

interface Value extends Shown {
  all: Top | null
  isAsked: boolean // for the text
  isText: boolean
  shown: DecorationSet
}

/** The box of the rows, one for each editor for as long as it is there. */
const boxes = new WeakMap<EditorView, HTMLElement>()
export function boxOf(view: EditorView): HTMLElement {
  let box = boxes.get(view)
  if (!box) {
    box = document.createElement('div')
    box.className = 'note-properties'
    boxes.set(view, box)
  }
  return box
}

const ROW = 30 // px, about

class RowsWidget extends WidgetType {
  constructor(readonly rows: number) {
    super()
  }
  // The same box whatever is in it: React draws the rows.
  override eq(): boolean {
    return true
  }
  override updateDOM(): boolean {
    return true
  }
  override get estimatedHeight(): number {
    return this.rows * ROW
  }
  override toDOM(view: EditorView): HTMLElement {
    const box = boxOf(view)
    // React comes a moment later. Growing from nothing, the box would push the
    // text out of sight: the editor keeps the first line it shows in place.
    if (!box.hasChildNodes()) box.style.minHeight = `${this.estimatedHeight}px`
    return box
  }
  override ignoreEvent(): boolean {
    return true
  }
}

/** Behind the first `---`: back to the rows, or why there are none. */
class TextWidget extends WidgetType {
  constructor(readonly canShow: boolean) {
    super()
  }
  override eq({ canShow }: TextWidget): boolean {
    return canShow === this.canShow
  }
  override toDOM(view: EditorView): HTMLElement {
    const box = document.createElement(this.canShow ? 'button' : 'span')
    box.className = 'note-properties-as-text'
    box.textContent = i18n.t(
      this.canShow ? 'properties.showRows' : 'properties.onlyText'
    )
    if (!(box instanceof HTMLButtonElement)) return box
    box.type = 'button'
    box.addEventListener('mousedown', event => event.preventDefault())
    box.addEventListener('click', () => {
      view.dispatch({ effects: showText.of(false) })
      view.focus()
    })
    return box
  }
  override ignoreEvent(): boolean {
    return true
  }
}

const hidden = Decoration.replace({})

function draw(state: EditorState, value: Omit<Value, 'shown'>): DecorationSet {
  const { top, isAdding } = value
  const all = propertiesOf(state.doc)
  const found: Range<Decoration>[] = []
  const rows = (top?.properties.length ?? 0) + 1
  const widget = new RowsWidget(rows)
  if (top) {
    // Without a line below it, the last one stays, empty, for the cursor.
    const isEnd = top.to === state.doc.length
    const to = isEnd ? top.close - 1 : top.to
    found.push(Decoration.replace({ widget, block: true }).range(0, to))
    if (isEnd) found.push(hidden.range(top.close, top.to))
  } else if (isAdding) {
    found.push(Decoration.widget({ widget, block: true, side: -1 }).range(0))
  }
  if (!top && all) {
    const text = new TextWidget(all.isSure)
    const { to } = state.doc.line(1)
    found.push(Decoration.widget({ widget: text, side: 1 }).range(to))
  }
  return Decoration.set(found, true)
}

/** Whether it is a cursor that is there, and not only what the search found. */
const hasCursorTo = (state: EditorState, to: number) =>
  state.selection.ranges.some(range => range.from <= to)

/** Whether a change can reach the properties, or make some. */
function touchesTop(tr: Transaction, top: Top | null): boolean {
  if (top) return tr.changes.touchesRange(0, top.to + 1) !== false
  const isBegun = tr.newDoc.line(1).text.trimEnd() === '---'
  return isBegun || tr.changes.touchesRange(0, 4) !== false
}

function next(
  state: EditorState,
  last: Value | null,
  tr: Transaction | null
): Value {
  const isUsed = host(state).properties !== undefined
  // A letter typed below them leaves the rows as they are.
  const isTheirs = !last || !tr || (tr.docChanged && touchesTop(tr, last.all))
  const all = !isTheirs ? last.all : isUsed ? propertiesOf(state.doc) : null
  let isAsked = last?.isAsked ?? false
  let isAdding = last?.isAdding ?? false
  let isBack = false // asked for the rows, wherever the cursor is
  for (const effect of tr?.effects ?? []) {
    if (effect.is(showText)) [isAsked, isBack] = [effect.value, !effect.value]
    if (effect.is(setAdding)) isAdding = effect.value
  }
  // Half a line typed, and they are no properties for a moment: still a text
  // that somebody writes, and no rows under the cursor with the next letter.
  const isBegun = state.doc.line(1).text.trimEnd() === '---'
  if (!all && !isBegun) isAsked = false
  const isIn = all !== null && isActive(state, 0, all.to)
  const isFound = isIn && !hasCursorTo(state, all.to)
  const wasText = last?.isText === true && !isBack
  const isText = all
    ? isAsked || !all.isSure || isFound || (wasText && isIn)
    : wasText && isBegun
  const value = { all, top: isText ? null : all, isAdding, isAsked, isText }
  const isSame =
    last !== null &&
    last.all === all &&
    last.top === value.top &&
    last.isAdding === isAdding &&
    last.isAsked === isAsked &&
    last.isText === isText
  if (isSame) return last
  return { ...value, shown: isUsed ? draw(state, value) : Decoration.none }
}

const field = StateField.define<Value>({
  create: state => next(state, null, null),
  update(value, tr) {
    const isStale =
      tr.docChanged ||
      tr.effects.length > 0 ||
      activeOf(tr.state) !== activeOf(tr.startState)
    return isStale ? next(tr.state, value, tr) : value
  },
  provide: f => EditorView.decorations.from(f, value => value.shown),
})

/** What the rows show; `top` is null while there are none. */
export const shownOf = (state: EditorState): Shown => state.field(field)

export const isShownAsText = (state: EditorState): boolean =>
  state.field(field).isText

/** Where the text begins that is not the rows'. */
export function textStart(state: EditorState): number {
  const { top } = shownOf(state)
  return top ? Math.min(top.to + 1, state.doc.length) : 0
}

class Watch {
  readonly shown: Watched<Shown>
  private readonly sized: ResizeObserver | undefined

  constructor(view: EditorView) {
    this.shown = new Watched(shownOf(view.state))
    // The rows get another height without the text knowing.
    if (typeof ResizeObserver === 'undefined') return
    this.sized = new ResizeObserver(() => view.requestMeasure())
    this.sized.observe(boxOf(view))
  }

  update({ state, view }: ViewUpdate): void {
    this.shown.set(shownOf(state))
    const { ranges } = state.selection
    const start = textStart(state)
    if (!view.hasFocus || ranges.every(({ from }) => from >= start)) return
    // The rows came where the cursor was: it goes below them.
    queueMicrotask(() => {
      if (!view.dom.isConnected) return
      const start = textStart(view.state)
      const { anchor, head } = view.state.selection.main
      if (Math.min(anchor, head) >= start) return
      view.dispatch({
        selection: {
          anchor: Math.max(anchor, start),
          head: Math.max(head, start),
        },
      })
    })
  }

  destroy(): void {
    this.sized?.disconnect()
  }
}

const watch = ViewPlugin.fromClass(Watch)

export const rowsOf = (view: EditorView) => view.plugin(watch)?.shown

export const propertyState: Extension = [activeRanges, field, watch]
