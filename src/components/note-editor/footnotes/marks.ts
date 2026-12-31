/**
 * How footnotes look at rest. A mark is its label, small and raised; one said
 * on the spot is a star; what a footnote says stands with its label before it
 * and the way back after it. The signs show where the cursor touches them.
 */
import { syntaxTree } from '@codemirror/language'
import { StateField, type EditorState, type Range } from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from '@codemirror/view'
import type { SyntaxNode } from '@lezer/common'
import i18n from '@/i18n/config'
import { drawnInLines } from '../preview/safe'
import { activeOf, isActive } from '../preview/active'
import { drawMark } from './draw-mark'
import { type Footnotes, footnoteField, footnotesOf } from './find'

const hidden = Decoration.replace({})
const line = (name: string) => Decoration.line({ class: name })
const wordsLine = line('note-def')
const firstLine = line('note-def-first')
const topLine = line('note-def-top') // the first of several, under a rule

const mark = (key: string, name: string) =>
  Decoration.mark({ class: name, attributes: { 'data-foot': key } })

/** ^[said on the spot], closed. */
class SaidWidget extends WidgetType {
  constructor(readonly source: string) {
    super()
  }
  override eq(other: SaidWidget): boolean {
    return other.source === this.source
  }
  override toDOM(): HTMLElement {
    return drawMark(this.source)
  }
  override ignoreEvent(): boolean {
    return false
  }
}

/** After what a footnote says: the way back, or that nothing leads here. */
class EndWidget extends WidgetType {
  constructor(
    readonly key: string,
    readonly isUsed: boolean,
    readonly isEmpty: boolean
  ) {
    super()
  }
  override eq(other: EndWidget): boolean {
    return (
      other.key === this.key &&
      other.isUsed === this.isUsed &&
      other.isEmpty === this.isEmpty
    )
  }
  override toDOM(): HTMLElement {
    const box = document.createElement('span')
    box.className = 'note-def-end'
    if (this.isEmpty) {
      const none = box.appendChild(document.createElement('span'))
      none.className = 'note-def-none'
      none.textContent = i18n.t('footnote.noText')
    }
    if (this.isUsed) {
      const back = box.appendChild(document.createElement('button'))
      back.type = 'button'
      back.tabIndex = -1 // Ctrl+Enter does it by keyboard
      back.className = 'note-def-back'
      back.dataset['back'] = this.key
      back.textContent = i18n.t('footnote.back')
    } else {
      const unused = box.appendChild(document.createElement('span'))
      unused.className = 'note-def-unused'
      unused.textContent = i18n.t('footnote.unused')
    }
    return box
  }
  override ignoreEvent(): boolean {
    return false
  }
}

const isWritten = (notes: Footnotes, key: string): boolean => {
  const text = notes.texts.get(key)
  return text !== undefined && text.to > text.start
}

/** Where a piece of a note is shown, what is missing may be in another. */
const saysMissing = (state: EditorState) => !state.readOnly

function build(view: EditorView): DecorationSet {
  const { state } = view
  const { doc } = state
  const notes = footnotesOf(state)
  if (notes.marks.length === 0 && notes.texts.size === 0) return Decoration.none
  const used = new Set(notes.marks.map(({ key }) => key))
  const found: Range<Decoration>[] = []

  const drawMarkAt = (from: number, to: number) => {
    const key = state.sliceDoc(from + 2, to - 1)
    const isMissing = saysMissing(state) && !isWritten(notes, key)
    const isOpen = isActive(state, from, to)
    const name = [
      isOpen ? 'note-foot-open' : 'note-foot',
      isMissing && 'note-foot-missing',
    ]
    found.push(
      mark(key, name.filter(Boolean).join(' ')).range(from + 2, to - 1)
    )
    if (isOpen) return
    found.push(hidden.range(from, from + 2), hidden.range(to - 1, to))
  }

  const drawText = (node: SyntaxNode, lineFrom: number, lineTo: number) => {
    const sign = node.getChild('FootnoteSign')
    if (!sign) return
    const first = doc.lineAt(node.from)
    const end = node.from + state.sliceDoc(node.from, node.to).trimEnd().length
    const last = doc.lineAt(Math.min(end, lineTo)).number
    for (
      let n = doc.lineAt(Math.max(node.from, lineFrom)).number;
      n <= last;
      n++
    )
      found.push(wordsLine.range(doc.line(n).from))
    if (first.to < lineFrom) return
    found.push(firstLine.range(first.from))
    if (node.prevSibling && node.prevSibling.name !== 'Footnote')
      found.push(topLine.range(first.from))
    const key = state.sliceDoc(sign.from + 2, sign.to - 2)
    const isUsed = used.has(key)
    const isEmpty = end <= sign.to
    const name = isUsed || !saysMissing(state) ? '' : ' note-def-lonely'
    found.push(
      Decoration.mark({ class: `note-def-label${name}` }).range(
        sign.from + 2,
        sign.to - 2
      )
    )
    if (!isActive(state, sign.from, sign.to))
      found.push(
        hidden.range(sign.from, sign.from + 2),
        hidden.range(sign.to - 2, sign.to)
      )
    if (!saysMissing(state)) return
    // After its first words; behind a list or a formula it would hang loose.
    const words = node.getChild('Paragraph')
    const at = words ? words.to : sign.to
    const widget = new EndWidget(key, isUsed, isEmpty)
    found.push(Decoration.widget({ widget, side: 1 }).range(at))
  }

  for (const { from, to } of view.visibleRanges)
    syntaxTree(state).iterate({
      from,
      to,
      enter: ({ name, node }) => {
        if (name === 'FootnoteRef') drawMarkAt(node.from, node.to)
        else if (name === 'Footnote') drawText(node, from, to)
      },
    })
  return drawnInLines(view.state.doc, found)
}

const plugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet

    constructor(view: EditorView) {
      this.decorations = build(view)
    }

    update({ state, startState, viewportChanged, view }: ViewUpdate): void {
      const isStale =
        viewportChanged ||
        footnotesOf(state) !== footnotesOf(startState) ||
        activeOf(state) !== activeOf(startState)
      if (isStale) this.decorations = build(view)
    }
  },
  { decorations: value => value.decorations }
)

// ---------------------------------------------------------------------------
// ^[said on the spot]. It may run over several lines, and only a state field
// may put something in the place of a line's end.

interface Said {
  notes: Footnotes
  shown: DecorationSet
}

function drawSaid(state: EditorState): Said {
  const notes = footnotesOf(state)
  const closed = notes.inline.filter(
    ({ from, to }) => !isActive(state, from, to)
  )
  const shown = Decoration.set(
    closed.map(({ from, to }) =>
      Decoration.replace({
        widget: new SaidWidget(state.sliceDoc(from, to)),
      }).range(from, to)
    )
  )
  return { notes, shown }
}

const said = StateField.define<Said>({
  create: drawSaid,
  update(value, tr) {
    const isSame =
      footnotesOf(tr.state) === value.notes &&
      (value.notes.inline.length === 0 ||
        activeOf(tr.state) === activeOf(tr.startState))
    return isSame ? value : drawSaid(tr.state)
  },
  provide: field => EditorView.decorations.from(field, value => value.shown),
})

export const footnoteMarks = [footnoteField, plugin, said]
