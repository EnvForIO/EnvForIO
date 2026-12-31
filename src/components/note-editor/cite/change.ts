/** What citing does to the text. Each is one step for Undo. */
import { isolateHistory } from '@codemirror/commands'
import { syntaxTree } from '@codemirror/language'
import {
  type ChangeSpec,
  type EditorState,
  StateEffect,
  type TransactionSpec,
} from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import type { SyntaxNode } from '@lezer/common'
import { toast } from 'sonner'
import { citePaper } from '@/api/citations'
import { errorText } from '@/api/error-text'
import type { CitedPaper } from '@/lib/tauri-bindings'
import { queryClient } from '@/lib/query-client'
import { isReadyToChange } from '../markdown/reading'
import { equationsOf } from '../math/numbers'
import { structure } from '../table/guard'
import { citeAround, citesOf } from './state'
import { citeAt, writtenBetween, type Cite, type CitePart } from './syntax'

/** Shows what can be cited at the `@` that this change puts before the cursor. */
export const offerHere = StateEffect.define<null>()

const step = (
  userEvent: string
): Pick<TransactionSpec, 'annotations' | 'userEvent'> => ({
  annotations: isolateHistory.of('full'),
  userEvent,
})

/** Tells the database that the key belongs to this paper from now on. */
export function settle(key: string, reference: string): void {
  citePaper(queryClient, key, reference).catch((error: unknown) =>
    toast.error(errorText(error))
  )
}

/** How a paper goes into the text: alone, with one more, with a page, or as a
 *  part of the sentence. */
export type How = 'alone' | 'another' | 'page' | 'inText'

/** The brackets around `pos` that hold it, or are about to. */
export function bracketsAround(state: EditorState, pos: number) {
  const line = state.doc.lineAt(pos)
  const open = /\[[^[\]]*$/.exec(line.text.slice(0, pos - line.from))
  if (!open || line.text[open.index - 1] === '[') return null
  const behind = line.text.slice(pos - line.from)
  const close = /^[^[\]]*\]/.exec(behind)
  return {
    from: line.from + open.index,
    /** Behind the `]`; null when there is none yet. */
    to: close ? pos + close[0].length : null,
  }
}

/** Puts `@key` in place of from..to, the `@` and what was typed after it. */
export function insertKey(
  view: EditorView,
  { from, to }: { from: number; to: number },
  key: string,
  how: How
): void {
  const { state } = view
  const around = bracketsAround(state, from)
  const isInText = how === 'inText' && !around
  const more = how === 'another' ? '; @' : how === 'page' ? ', p. ' : ''
  const open = around || isInText ? '' : '['
  const close = isInText || (around && around.to !== null) ? '' : ']'
  const isBracketed = !isInText
  const put = writtenBetween(
    open || state.sliceDoc(Math.max(0, from - 2), from),
    key,
    more || close || state.sliceDoc(to, to + 3),
    isBracketed
  )
  const insert = `${open}${put}${more}`
  // Behind the brackets when nothing more comes in them.
  const isLast = around?.to === to + 1 || close !== ''
  const ends = more === '' && isLast && !isInText
  view.dispatch({
    changes: { from, to, insert: insert + close },
    selection: { anchor: from + insert.length + (ends ? 1 : 0) },
    effects: how === 'another' ? offerHere.of(null) : [],
    scrollIntoView: true,
    ...step('input.complete'),
  })
}

/** An equation whose name no `@` can have: "limit" of `\label{limit}`. */
export function insertReference(
  view: EditorView,
  { from, to }: { from: number; to: number },
  label: string
): void {
  const insert = `\\eqref{${label}}`
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + insert.length },
    scrollIntoView: true,
    ...step('input.complete'),
  })
}

/** What is left when no other paper or page came after all. */
const UNFINISHED = /(?:\s*;\s*@?\s*|\s*,\s*(?:pp?\.?)?\s*)$/

/** Enter in the brackets of a citation: goes on behind them. */
export function leaveBrackets(view: EditorView): boolean {
  const { state } = view
  const { head, empty } = state.selection.main
  const around = empty ? bracketsAround(state, head) : null
  if (!around?.to) return false
  const inner = state.sliceDoc(around.from + 1, around.to - 1)
  const kept = inner.replace(UNFINISHED, '')
  // Other brackets, and those of a link, have an Enter as any text.
  const behind = state.sliceDoc(around.to, around.to + 1)
  if (!citeAt(`[${kept}]${behind}`, 0)) return false
  const end = around.from + 1 + kept.length
  view.dispatch({
    changes: { from: end, to: around.to - 1 },
    selection: { anchor: end + 1 },
    scrollIntoView: true,
    ...(kept === inner ? { userEvent: 'select' } : step('delete')),
  })
  return true
}

/** `part` with this key, so that Pandoc reads it where it stands. */
function rewritten(
  { doc }: EditorState,
  cite: Cite,
  { from, to, isYearOnly }: CitePart,
  key: string
): ChangeSpec {
  const start = isYearOnly ? from - 1 : from // its "-" goes along
  const put = writtenBetween(
    doc.sliceString(Math.max(0, start - 2), start),
    key,
    doc.sliceString(to, to + 3),
    cite.isBracketed
  )
  const insert = isYearOnly ? put.replace('@', '-@') : put
  return { from: start, to, insert }
}

/** Sets the citation at `pos` apart from the words around it. */
export function setApart(view: EditorView, pos: number, key: string): void {
  const cite = citeAround(view.state, pos)
  const part = cite?.parts.find(p => p.key === key)
  if (!cite || !part) return
  view.focus() // for Ctrl+Z
  view.dispatch({
    changes: rewritten(view.state, cite, part, key),
    ...step('input.complete'),
  })
}

/** The note cites `paper` wherever it has `key`. */
export function choosePaper(
  view: EditorView,
  key: string,
  paper: CitedPaper
): void {
  if (!isReadyToChange(view)) return
  const changes: ChangeSpec[] = citesOf(view.state)
    .all.flatMap(cite => cite.parts.map(part => ({ cite, part })))
    .filter(({ part }) => part.key === key && paper.key !== key)
    .map(({ cite, part }) => rewritten(view.state, cite, part, paper.key))
  if (changes.length > 0) view.dispatch({ changes, ...step('input.complete') })
  settle(paper.key, paper.reference)
}

// ---------------------------------------------------------------------------
// From the menu of the note

/** Types an `@` at the cursor, apart from the word before it. */
export function startCiting(view: EditorView): void {
  const { state } = view
  const { to } = state.selection.main // a selection stays; the paper is after it
  const before = state.sliceDoc(Math.max(0, to - 1), to)
  const insert = `${/^[^\s([\u3000-\u303f\uff00-\uffef]$/.test(before) ? ' ' : ''}@`
  view.focus()
  view.dispatch({
    changes: { from: to, insert },
    selection: { anchor: to + insert.length },
    effects: offerHere.of(null),
    scrollIntoView: true,
    ...step('input'),
  })
}

/** Nothing can be put into these: a formula goes below them. */
const WHOLE =
  /^(?:Table|FencedCode|CodeBlock|BlockMath|OpenMath|HTMLBlock|CommentBlock|Footnote)$/

/** The line after which a block can stand, for the cursor at `pos`, and what
 *  its own lines begin with to stay in the same item or quote. */
function placeForBlock(state: EditorState, pos: number) {
  const { doc } = state
  const tree = syntaxTree(state)
  const start = doc.lineAt(pos)
  // From behind the marks of the line, which are not in what they begin.
  const text = start.from + (/^[\s>]*/.exec(start.text)?.[0].length ?? 0)
  const chain = (at: number, side: 1 | -1) => {
    const found: SyntaxNode[] = []
    let node: SyntaxNode | null = tree.resolveInner(at, side)
    for (; node; node = node.parent) found.push(node)
    return found
  }
  const around = [
    ...chain(text, 1),
    ...chain(pos, -1),
    ...chain(start.to, -1),
  ].filter(node => node.to >= start.from)
  const whole = around.filter(node => WHOLE.test(node.name))
  const block = whole.find(node => node.name === 'Footnote') ?? whole[0]
  const first = block ? doc.lineAt(block.from) : start
  const last = block ? doc.lineAt(block.to) : start

  const isIn = (name: string) => around.some(node => node.name === name)
  const isItem = isIn('ListItem')
  const marks = isItem
    ? /^(?:\s*(?:>|(?:[-*+]|\d+[.)])(?=\s|$)))*\s*/
    : /^[\s>]*/
  const isInside = block?.name !== 'Footnote' && (isItem || isIn('Blockquote'))
  const signs = isInside ? (marks.exec(first.text)?.[0] ?? '') : ''
  const isEmpty = !block && start.text.slice(signs.length).trim() === '' // "- " or "> " alone
  return {
    line: last,
    before: signs.replace(/[^\s>]/g, ' '),
    isEmpty,
    isMarked: isEmpty && signs.trim() !== '',
  }
}

/**
 * A formula with the next free label, below what the cursor is in: a line, or
 * a table, code or formula as a whole, which can hold none that is numbered.
 * In an item of a list or a quote it stays in there.
 */
export function addEquation(view: EditorView): void {
  if (!isReadyToChange(view)) return
  const { state } = view
  const { doc } = state
  const labels = equationsOf(state)
  let n = labels.size + 1
  while (labels.has(`eq:${n}`)) n++
  const { line, before, isEmpty, isMarked } = placeForBlock(
    state,
    state.selection.main.head
  )
  const isBlank = (number: number) =>
    number < 1 || number > doc.lines || /^[\s>]*$/.test(doc.line(number).text)
  const blank = before.trimEnd()
  const above = !isEmpty
    ? `\n${blank}\n${before}`
    : isMarked || isBlank(line.number - 1)
      ? ''
      : `${blank}\n${before}`
  const below = isBlank(line.number + 1) ? '' : `\n${blank}`
  // On an empty line only its marks stay.
  const from = isEmpty && !isMarked ? line.from : line.to
  const start = `${above}$$\n${before}`
  view.focus()
  view.dispatch({
    changes: {
      from,
      to: line.to,
      insert: `${start}\n${before}$$ {#eq:${n}}${below}`,
    },
    selection: { anchor: from + start.length },
    scrollIntoView: true,
    ...step('input'),
    // Not text for the cell that the cursor is in.
    annotations: [isolateHistory.of('full'), structure.of(true)],
  })
}
