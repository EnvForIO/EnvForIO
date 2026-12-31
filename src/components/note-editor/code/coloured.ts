/**
 * The code of a block as it is coloured on the page: its lines, each in pieces
 * of one style. The styles are those of the notes (`markdown/highlight.ts`),
 * so a picture of the code has the same ones.
 */
import {
  ensureSyntaxTree,
  syntaxTree,
  type TagStyle,
} from '@codemirror/language'
import type { EditorState } from '@codemirror/state'
import type { SyntaxNode } from '@lezer/common'
import { highlightTree, tagHighlighter } from '@lezer/highlight'
import { diagramOf } from '../diagrams'
import { noteHighlight } from '../markdown/highlight'

export interface Piece {
  text: string
  /** Null is the ink of the text. */
  style: TagStyle | null
}

export interface Code {
  lines: Piece[][]
  /** The first and last of the lines that are selected, from 0, or null. */
  selected: { first: number; last: number } | null
}

const styles = noteHighlight.specs
const byNumber = tagHighlighter(
  styles.map((style, i) => ({ tag: style.tag, class: String(i) }))
)

/** The code block a place is in, if it is not one drawn as a diagram. */
export function blockAt(state: EditorState, pos: number): SyntaxNode | null {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1)
  while (node && node.name !== 'FencedCode') node = node.parent
  return node && diagramOf(state, node) === null ? node : null
}

/** Where the code is in each line between the fences, without the marks of a
 *  quote around it. */
export function codeRanges(state: EditorState, block: SyntaxNode) {
  const { doc } = state
  const [open, close] = block.getChildren('CodeMark')
  const texts = block.getChildren('CodeText')
  const first = doc.lineAt(open?.from ?? block.from).number + 1
  const last = doc.lineAt(close?.from ?? block.to).number - (close ? 1 : 0)
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => {
    const line = doc.line(first + i)
    const pieces = texts
      .filter(text => text.to >= line.from && text.from <= line.to)
      .map(text => ({
        from: Math.max(text.from, line.from),
        to: Math.min(text.to, line.to),
      }))
    return { line, pieces }
  })
}

/** Lines count as selected when there are several, or one is whole: a single
 *  word that happens to be selected means none. */
function selectedLines(
  state: EditorState,
  ranges: ReturnType<typeof codeRanges>
): Code['selected'] {
  const { from, to, empty } = state.selection.main
  if (empty) return null
  const inside = ranges.flatMap(({ line }, i) =>
    line.from < to && line.to > from ? [i] : []
  )
  const [first] = inside
  const last = inside.at(-1)
  if (first === undefined || last === undefined) return null
  if (first === last) {
    const code = ranges[first]
    const start = code?.pieces[0]?.from ?? 0
    const indent = /^\s*/.exec(state.sliceDoc(start, code?.line.to))?.[0] ?? ''
    if (from > start + indent.length || to < (code?.line.to ?? 0)) return null
  }
  return { first, last }
}

export function colouredCode(state: EditorState, pos: number): Code | null {
  const block = blockAt(state, pos)
  if (!block) return null
  const tree = ensureSyntaxTree(state, block.to, 200) ?? syntaxTree(state)
  const spans: { from: number; to: number; style: TagStyle | null }[] = []
  highlightTree(
    tree,
    byNumber,
    (from, to, names) => {
      const style = styles[Number(names.split(' ').at(-1))] ?? null
      spans.push({ from, to, style })
    },
    block.from,
    block.to
  )
  const ranges = codeRanges(state, block)
  let next = 0 // the first span that may reach into the line
  const lines = ranges.map(({ pieces }) => {
    const line: Piece[] = []
    const add = (from: number, to: number, style: TagStyle | null) => {
      if (to > from) line.push({ text: state.sliceDoc(from, to), style })
    }
    for (const { from, to } of pieces) {
      let at = from
      while (next < spans.length && (spans[next]?.to ?? 0) <= from) next++
      for (let i = next; i < spans.length; i++) {
        const span = spans[i]
        if (!span || span.from >= to) break
        const start = Math.max(span.from, at)
        add(at, start, null)
        at = Math.min(span.to, to)
        add(start, at, span.style)
      }
      add(at, to, null)
    }
    return line
  })
  return { lines, selected: selectedLines(state, ranges) }
}
