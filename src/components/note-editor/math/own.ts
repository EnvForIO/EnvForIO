/**
 * Formulas written as in a paper, `\begin{align} … \end{align}` without `$$`.
 * What is typed there is what stands there: no `\\` and no `&` by itself, and
 * Enter is a new line. Only the `\end` comes along with a `\begin`.
 *
 * Whoever types the `\end` all the same would have it twice. So the one that
 * follows goes when it has no `\begin` of its own any more. That is told from
 * the text alone: nothing is remembered, and it is the same after Ctrl+Z, a
 * click somewhere else, or when the note was opened anew.
 */
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import {
  EditorSelection,
  EditorState,
  type Extension,
  type TransactionSpec,
} from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import type { SyntaxNode } from '@lezer/common'
import { openerOf } from '../markdown/math-lines'
import { step } from './apply'
import { formulaAt, inCode } from './context'

const COMMENT = /(?<!\\)((?:\\\\)*)%.*/g

/** Not the `\\begin` that is a new row and a word. */
const SIGNS = /(?<!\\)(?:\\\\)*\\(begin|end)\{([a-zA-Z]+\*?)\}/g

/** Whether what comes behind `before` is in a `% comment`. */
export function inComment(before: string): boolean {
  const line = before.slice(before.lastIndexOf('\n') + 1)
  return line.replace(COMMENT, '').length < line.length
}

/** The innermost environment that is open behind `before`. */
export function openEnvironment(before: string): string | null {
  const open: string[] = []
  const signs = before.replace(COMMENT, '$1').matchAll(SIGNS)
  for (const [, side, name = ''] of signs) {
    if (side === 'begin') open.push(name)
    else open.pop()
  }
  return open.at(-1) ?? null
}

// ---------------------------------------------------------------------------
// \end

/** How many `\begin{align}` are open at the end of a formula's text. */
function openAt(text: string, name: string): number {
  let open = 0
  for (const [, side, other] of text.replace(COMMENT, '$1').matchAll(SIGNS))
    if (other === name)
      open = side === 'begin' ? open + 1 : Math.max(0, open - 1)
  return open
}

/**
 * How much of `after` is an `\end` too many, once `before` ends with one: only
 * blank space stands between the two, and the one that was typed has taken the
 * last `\begin`. `before` is that of the formula only: what is open further up
 * in the note is no business of this one.
 */
function spareEnd(before: string, after: string): number {
  const name = /\\end\{([a-zA-Z]+\*?)\}$/.exec(before)?.[1]
  const next = /^[\s>]*\\end\{([a-zA-Z]+\*?)\}/.exec(after)
  if (!name || next?.[1] !== name) return 0
  const above = before.slice(0, -name.length - 6) // \end{}
  if (inComment(above)) return 0
  return openAt(above, name) === 1 ? next[0].length : 0
}

/** The `\begin{align}` without its `\end` that `pos` is in. */
function openMath(state: EditorState, pos: number): SyntaxNode | null {
  const tree = ensureSyntaxTree(state, pos, 50) ?? syntaxTree(state)
  let node: SyntaxNode | null = tree.resolveInner(pos, -1)
  while (node && node.name !== 'OpenMath') node = node.parent
  return node
}

/** Where the formula begins that `pos` is in. */
const startOf = (state: EditorState, pos: number): number | null =>
  formulaAt(state, pos)?.from ?? openMath(state, pos)?.from ?? null

const LONGEST = 2000 // characters between two \end that are looked at

/** Behind what was typed or pasted: the ends that are too many now. */
function spareEnds(
  start: EditorState,
  changes: TransactionSpec['changes'] & { iterChanges: IterChanges }
): { from: number; to: number }[] {
  const found: { from: number; to: number }[] = []
  changes.iterChanges((fromA, toA, _, toB, inserted) => {
    const words = inserted.toString()
    if (!words.endsWith('}')) return
    const after = start.sliceDoc(toA, toA + LONGEST)
    const from = /^[\s>]*\\end\{/.test(after) ? startOf(start, fromA) : null
    if (from === null) return
    const before = start.sliceDoc(from, fromA) + words
    const length = spareEnd(before, after)
    if (length > 0) found.push({ from: toB, to: toB + length })
  })
  return found
}
type IterChanges = (
  f: (
    fromA: number,
    toA: number,
    fromB: number,
    toB: number,
    inserted: { toString(): string }
  ) => void
) => void

/** In the same step as the typing, so that Ctrl+Z takes back both. */
const oneEnd = EditorState.transactionFilter.of(tr => {
  if (!tr.docChanged || !tr.isUserEvent('input')) return tr
  // The text of an input method must not change under it: see `composed`.
  if (tr.isUserEvent('input.type.compose')) return tr
  const spare = spareEnds(tr.startState, tr.changes)
  return spare.length === 0 ? tr : [tr, { changes: spare, sequential: true }]
})

/** Ctrl+Z brings the other `\end` back, and the cursor would come to stand
 *  behind it: what is typed next belongs where it was. */
const beforeEnd = EditorView.updateListener.of(({ transactions, view }) => {
  const last = transactions.at(-1)
  if (!last?.docChanged || !last.isUserEvent('undo')) return
  const { head, empty } = view.state.selection.main
  last.changes.iterChanges((_fromA, _toA, fromB, toB, inserted) => {
    const isEnd = /^[\s>]*\\end\{[a-zA-Z]+\*?\}$/.test(inserted.toString())
    if (empty && head === toB && isEnd)
      view.dispatch({ selection: { anchor: fromB } })
  })
})

// ---------------------------------------------------------------------------
// \begin

/** "align" when `line`, up to the cursor, is `\begin{align}`. */
function ownName(line: string): string | null {
  const text = /^[\s>]*(?:(?:[-*+]|\d+[.)])\s+)*(\\begin\{[a-z]+\*?\})$/.exec(
    line
  )
  const opener = text?.[1] ? openerOf(text[1]) : null
  return opener?.kind === 'environment' ? opener.name : null
}

/** Whether `\end{align}` comes before the next one begins. */
function hasEnd(state: EditorState, line: number, name: string): boolean {
  const { doc } = state
  const start = Math.min(doc.line(line).to + 1, doc.length)
  const below = doc.sliceString(start).replace(COMMENT, '$1')
  const next = below.indexOf(`\\begin{${name}}`)
  const end = below.indexOf(`\\end{${name}}`)
  return end >= 0 && (next < 0 || end < next)
}

/** Adds the `\end{align}` once `\begin{align}` stands before the cursor. */
export function addEnd(view: EditorView): void {
  const { state } = view
  const { head, empty } = state.selection.main
  const line = state.doc.lineAt(head)
  if (!empty || state.selection.ranges.length > 1 || head !== line.to) return
  const name = ownName(line.text)
  if (!name || inCode(state, head) || hasEnd(state, line.number, name)) return
  const before = line.text.slice(0, line.text.indexOf('\\begin'))
  step(view, {
    changes: {
      from: head,
      insert: `\n${before.replace(/[^\s>]/g, ' ')}\\end{${name}}`,
    },
    selection: { anchor: head },
    userEvent: 'input.complete',
  })
}

/** An input method was at work: what it wrote is only complete now. */
const composed = EditorView.domEventHandlers({
  compositionend: (event, view) => {
    if (event.data.endsWith('}'))
      setTimeout(() => {
        if (!view.dom.isConnected || view.composing) return
        const { state } = view
        const { head } = state.selection.main
        const after = state.sliceDoc(head, head + LONGEST)
        const line = state.sliceDoc(state.doc.lineAt(head).from, head)
        const typed = /\\end\{[a-zA-Z]+\*?\}$/.exec(line)?.[0].length ?? 0
        const from = startOf(state, head - typed)
        const length =
          from === null ? 0 : spareEnd(state.sliceDoc(from, head), after)
        if (length > 0)
          view.dispatch({
            changes: { from: head, to: head + length },
            userEvent: 'input.type.compose', // one step with what it wrote
          })
        else addEnd(view)
      })
    return false
  },
})

// ---------------------------------------------------------------------------
// Enter

/** In LaTeX's own, also while its `\end` is missing. */
function isInOwn(state: EditorState, pos: number): boolean {
  const formula = formulaAt(state, pos)
  if (formula) return formula.isOwn
  const begin = openMath(state, pos)?.getChild('MathMark')
  return !!begin && pos >= begin.to
}

/** A new line that stays in the list or quote, and nothing else. */
export function newLine(view: EditorView): boolean {
  const { state } = view
  if (!state.selection.ranges.every(({ from }) => isInOwn(state, from)))
    return false
  const spec = state.changeByRange(({ from, to }) => {
    const line = state.doc.lineAt(from)
    const before = line.text.slice(0, from - line.from)
    const marks = /^(?:[\s>]|(?:[-*+]|\d+[.)])\s)*/.exec(before)?.[0] ?? ''
    const insert = state.lineBreak + marks.replace(/[^\s>]/g, ' ')
    return {
      changes: { from, to, insert },
      range: EditorSelection.cursor(from + insert.length),
    }
  })
  view.dispatch(spec, { scrollIntoView: true, userEvent: 'input' })
  return true
}

export const own: Extension = [oneEnd, beforeEnd, composed]
