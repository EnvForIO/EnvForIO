/**
 * Draws citations in place of their source, like formulas: the source shows
 * while the cursor is in it. Only the lines in sight are looked at.
 */
import { syntaxTree } from '@codemirror/language'
import type { Extension, Range } from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from '@codemirror/view'
import { areSameNumbers, equationsOf } from '../math/numbers'
import { activeOf, activeRanges, isActive } from '../preview/active'
import { drawnInLines } from '../preview/safe'
import { bracketsAround } from './change'
import { drawInto, fillBoxes, shownOf, type Shown } from './draw'
import { library } from './library'
import { citeAround, citeOf, citesOf, citeState } from './state'

class CiteWidget extends WidgetType {
  private readonly drawn: string

  constructor(readonly shown: readonly Shown[]) {
    super()
    this.drawn = JSON.stringify(shown)
  }

  override eq(other: CiteWidget): boolean {
    return other.drawn === this.drawn
  }

  override toDOM(): HTMLElement {
    const box = document.createElement('span')
    box.className = 'note-cite'
    drawInto(box, this.shown)
    return box
  }

  override ignoreEvent(event: Event): boolean {
    return event.type !== 'mousedown' && event.type !== 'click'
  }
}

/** The point after a citation is drawn with it, or it could stand alone at the
 *  beginning of the next line: browsers break a line behind a widget. */
const POINT = /^[.,;:!?)。，；：！？）]/

const source = Decoration.mark({ class: 'note-cite-source' })

function build(view: EditorView): DecorationSet {
  const { state } = view
  const found: Range<Decoration>[] = []
  if (citesOf(state).all.length === 0) return Decoration.none
  const tree = syntaxTree(state)
  for (const { from, to } of view.visibleRanges)
    tree.iterate({
      from,
      to,
      enter: node => {
        if (node.name !== 'Citation') return true
        const cite = citeOf(state, node.node)
        const shown = cite && shownOf(state, cite)
        if (!cite || !shown) return false
        const { from, to } = cite
        const isOneLine = to <= state.doc.lineAt(from).to
        // In brackets that are being filled: "[@a; @".
        const open = cite.isBracketed ? null : bracketsAround(state, from)
        const isOpen =
          isActive(state, from, to) ||
          (open !== null && isActive(state, open.from + 1, open.to ?? to))
        if (isOpen || !isOneLine) {
          found.push(source.range(from, to))
          return false
        }
        const point = POINT.exec(state.sliceDoc(to, to + 1))?.[0]
        const widget = new CiteWidget(
          point ? [...shown, { text: point }] : shown
        )
        const end = to + (point ? 1 : 0)
        found.push(Decoration.replace({ widget }).range(from, end))
        return false
      },
    })
  return drawnInLines(state.doc, found)
}

const drawn = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet

    constructor(readonly view: EditorView) {
      this.decorations = build(view)
      this.fill()
    }

    update(update: ViewUpdate): void {
      const { state, startState, docChanged, viewportChanged } = update
      const isOther =
        citesOf(state).papers !== citesOf(startState).papers ||
        citesOf(state).lost !== citesOf(startState).lost ||
        !areSameNumbers(equationsOf(state), equationsOf(startState))
      if (
        docChanged ||
        viewportChanged ||
        isOther ||
        activeOf(state) !== activeOf(startState)
      )
        this.decorations = build(update.view)
      if (isOther || viewportChanged || update.geometryChanged) this.fill()
    }

    /** After the view has drawn: the tables come with it. */
    fill(): void {
      this.view.requestMeasure({
        key: this,
        read: () => null,
        write: (_, view) => fillBoxes(view.state, view.contentDOM),
      })
    }
  },
  { decorations: value => value.decorations }
)

/** A click goes into the source, behind the key; Ctrl+click is `open.ts`. */
const intoSource = EditorView.domEventHandlers({
  mousedown(event, view) {
    const box = (event.target as Element).closest<HTMLElement>('.note-cite')
    if (!box || box.dataset['cite'] !== undefined) return false
    if (event.button !== 0 || event.ctrlKey || event.metaKey) return false
    const cite = citeAround(view.state, view.posAtDOM(box))
    if (!cite) return false
    event.preventDefault()
    const { key } =
      (event.target as Element).closest<HTMLElement>('[data-key]')?.dataset ??
      {}
    const part = cite.parts.find(p => p.key === key) ?? cite.parts.at(-1)
    view.dispatch({ selection: { anchor: part?.to ?? cite.to } })
    view.focus()
    return true
  },
})

/** Only to read: in cards and in the history of a note, too. */
export const citePreview: Extension = [
  activeRanges,
  citeState,
  library,
  drawn,
  intoSource,
]
