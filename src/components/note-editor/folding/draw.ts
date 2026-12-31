/**
 * How folds look: a chevron in the margin of each heading that has something
 * below it, and behind a folded one how many lines are away. The chevron
 * stands at the end of the line in the text and is moved by CSS, so the
 * cursor at the start of the heading has nothing beside it.
 */
import { type Extension, type Range, StateField } from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from '@codemirror/view'
import i18n from '@/i18n/config'
import { tip } from '@/lib/tip'
import { type Section, sectionsOf } from '../outline/sections'
import { type Fold, foldField, foldsOf, openFolds, outermost } from './folds'
import { toggleSection } from './commands'

const KEYS = {
  fold: 'CmdOrCtrl+Shift+BracketLeft',
  open: 'CmdOrCtrl+Shift+BracketRight',
}
const CHEVRON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>'

function button(className: string, label: string, keys: string): HTMLElement {
  const element = document.createElement('button')
  element.type = 'button'
  element.className = className
  element.tabIndex = -1 // the keys do the same
  element.setAttribute('aria-label', label)
  for (const [name, value] of Object.entries(tip(label, keys)))
    if (value !== undefined) element.setAttribute(name, value)
  // The cursor stays where it is.
  element.addEventListener('mousedown', event => event.preventDefault())
  return element
}

/** The section whose heading holds this element. */
function sectionOf(view: EditorView, element: HTMLElement): Section | null {
  const { doc } = view.state
  const { from } = doc.lineAt(view.posAtDOM(element))
  return sectionsOf(doc).find(section => section.from === from) ?? null
}

class FoldMark extends WidgetType {
  constructor(readonly isShut: boolean) {
    super()
  }
  override eq(other: FoldMark): boolean {
    return other.isShut === this.isShut
  }
  override toDOM(view: EditorView): HTMLElement {
    const label = i18n.t(this.isShut ? 'outline.open' : 'outline.fold')
    const mark = button('note-fold', label, this.isShut ? KEYS.open : KEYS.fold)
    mark.setAttribute('aria-expanded', String(!this.isShut))
    mark.innerHTML = CHEVRON
    mark.addEventListener('click', () => {
      const section = sectionOf(view, mark)
      if (section) toggleSection(view, section)
    })
    return mark
  }
  override ignoreEvent(): boolean {
    return true
  }
}

class FoldedLines extends WidgetType {
  constructor(readonly count: number) {
    super()
  }
  override eq(other: FoldedLines): boolean {
    return other.count === this.count
  }
  override toDOM(view: EditorView): HTMLElement {
    const text = i18n.t('outline.lines', { count: this.count })
    const box = button('note-folded', i18n.t('outline.open'), KEYS.open)
    box.removeAttribute('aria-label')
    box.textContent = text
    box.addEventListener('click', () => {
      const { from } = view.state.doc.lineAt(view.posAtDOM(box))
      const fold = foldsOf(view.state).find(
        f => view.state.doc.lineAt(f.from).from === from
      )
      if (fold) view.dispatch(openFolds([fold]))
    })
    return box
  }
  override ignoreEvent(): boolean {
    return true
  }
}

interface Hidden {
  folds: readonly Fold[]
  ranges: DecorationSet
}

/** From a field, as only that may hide whole lines. */
const hidden = StateField.define<Hidden>({
  create: () => ({ folds: [], ranges: Decoration.none }),
  update(value, { state }) {
    const folds = foldsOf(state)
    if (folds === value.folds) return value
    const { doc } = state
    const ranges = outermost(folds).map(({ from, to }) => {
      // Without the empty lines at its end.
      const text = doc.sliceString(from, to).trimEnd()
      const count = text.split('\n').length - 1
      const widget = new FoldedLines(Math.max(1, count))
      return Decoration.replace({ widget }).range(from, to)
    })
    return { folds, ranges: Decoration.set(ranges) }
  },
  provide: field => [
    EditorView.decorations.from(field, value => value.ranges),
    EditorView.atomicRanges.of(view => view.state.field(field).ranges),
  ],
})

function marks(view: EditorView): DecorationSet {
  const { state } = view
  const folds = foldsOf(state)
  const found: Range<Decoration>[] = []
  const sections = sectionsOf(state.doc)
  for (const { from, to } of view.visibleRanges)
    for (const section of sections) {
      if (section.from > to) break
      if (section.from < from || section.lines === 0) continue
      const isShut = folds.some(fold => fold.from === section.head)
      const widget = new FoldMark(isShut)
      found.push(Decoration.widget({ widget, side: 1 }).range(section.head))
    }
  return Decoration.set(found)
}

const chevrons = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet
    constructor(view: EditorView) {
      this.decorations = marks(view)
    }
    update(update: ViewUpdate): void {
      const { view, state, startState } = update
      if (
        update.docChanged ||
        update.viewportChanged ||
        foldsOf(state) !== foldsOf(startState)
      )
        this.decorations = marks(view)
    }
  },
  { decorations: value => value.decorations }
)

export const foldLook: Extension = [foldField, hidden, chevrons]
