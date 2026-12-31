/**
 * All footnotes of a note: their marks in the text and what they say. Found
 * anew after each change: the text is searched for the two signs, and only
 * those are looked up in the syntax tree, so a long note costs little.
 */
import { syntaxTree } from '@codemirror/language'
import { StateField, type EditorState } from '@codemirror/state'
import type { SyntaxNode, Tree } from '@lezer/common'
import { wholeTree } from '../markdown/reading'
import { readWords } from './words'

interface Range {
  from: number
  to: number
}

export interface Mark extends Range {
  key: string // as written: "1", "name"
}

export interface Footnote extends Mark {
  /** Where its words begin, after "[^1]: ". `to` is where they end. */
  start: number
}

export interface Footnotes {
  marks: readonly Mark[]
  /** The first of each key counts, as for GitHub. */
  texts: ReadonlyMap<string, Footnote>
  /** Those said on the spot, with the ^[ and ]. */
  inline: readonly Range[]
  /** Labels in what is not read yet, whether or not they are one. */
  unread: readonly string[]
}

const SIGN = /\[\^|\^\[/g
const LABEL = /^\[\^([^\s^[\]]+)\](:?)[ \t]*/

/** The footnote whose signs begin at `at`, by the syntax tree. */
function nodeAt(tree: Tree, at: number): SyntaxNode | null {
  let node: SyntaxNode | null = tree.resolveInner(at, 1)
  while (node && !/^(Footnote|FootnoteRef|InlineFootnote)$/.test(node.name))
    node = node.parent
  return node?.from === at ? node : null
}

function find(state: EditorState, tree: Tree): Footnotes {
  const text = state.doc.toString()
  const marks: Mark[] = []
  const texts = new Map<string, Footnote>()
  const inline: Range[] = []
  const unread: string[] = []
  for (const { index: from } of text.matchAll(SIGN)) {
    // A long note is still being read in the background: until then a line
    // that begins like a footnote is taken for one.
    const isRead = from < tree.length
    const node = isRead ? nodeAt(tree, from) : null
    if (isRead && !node) continue
    if (node?.name === 'InlineFootnote') {
      inline.push({ from, to: node.to })
      continue
    }
    const label = LABEL.exec(text.slice(from, from + 220))
    const key = label?.[1]
    if (!label || !key) continue
    const line = state.doc.lineAt(from)
    const isText = node
      ? node.name === 'Footnote'
      : label[2] === ':' && line.from === from
    if (!isText) {
      const to = from + key.length + 3
      if (node) marks.push({ key, from, to })
      else unread.push(key)
      continue
    }
    if (texts.has(key)) continue
    const end = node?.to ?? line.to
    const whole = text.slice(from, end).trimEnd()
    const start = Math.min(from + label[0].length, end)
    texts.set(key, {
      key,
      from,
      start,
      to: Math.max(start, from + whole.length),
    })
  }
  return { marks, texts, inline, unread }
}

interface Found {
  tree: Tree
  notes: Footnotes
}

export const footnoteField = StateField.define<Found>({
  create(state) {
    const tree = syntaxTree(state)
    return { tree, notes: find(state, tree) }
  },
  update(value, tr) {
    const tree = syntaxTree(tr.state)
    if (!tr.docChanged && tree === value.tree) return value
    return { tree, notes: find(tr.state, tree) }
  },
})

export const footnotesOf = (state: EditorState): Footnotes =>
  state.field(footnoteField).notes

/** The same with the whole note read, before something is written in it; null
 *  when there was no time for that. */
export function allFootnotes(
  state: EditorState,
  patience?: number
): Footnotes | null {
  const tree = wholeTree(state, patience)
  return tree && find(state, tree)
}

/** What a footnote says, without the marks of a quote and the indents. */
export function wordsOf(state: EditorState, key: string): string {
  const found = footnotesOf(state).texts.get(key)
  return found ? readWords(state, found) : ''
}

/** The mark around `pos`, its ends included. */
export const markAt = (state: EditorState, pos: number): Mark | undefined =>
  footnotesOf(state).marks.find(mark => mark.from <= pos && pos <= mark.to)

/** The footnote whose own text holds `pos`. */
export function textAt(state: EditorState, pos: number): Footnote | undefined {
  for (const text of footnotesOf(state).texts.values())
    if (text.from <= pos && pos <= text.to) return text
  return undefined
}

/** All labels that are taken: of those with words, and of marks without. */
export function keysOf(state: EditorState): string[] {
  const { marks, texts, unread } = footnotesOf(state)
  const marked = marks.map(({ key }) => key)
  return [...new Set([...texts.keys(), ...marked, ...unread])]
}
