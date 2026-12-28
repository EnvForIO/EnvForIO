/**
 * Keeps the line with the cursor where it is on the screen. Leaving a formula
 * or a table folds its source away, and everything below would jump up by
 * that much; instead the page scrolls by the same amount. Also keeps the live
 * picture of a formula in sight, not only the source above it.
 */
import type { Transaction } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { formulaAt } from '../math/context'
import { blocksOf } from './blocks'

/** Room kept below the cursor when it is scrolled into view. */
export const roomBelow = EditorView.scrollMargins.of(view => {
  const { doc, selection } = view.state
  const line = view.defaultLineHeight
  const formula = formulaAt(view.state, selection.main.head)
  const picture = view.dom.querySelector<HTMLElement>('.note-live-block')
  if (!formula || !picture) return { bottom: 2 * line }
  const head = doc.lineAt(selection.main.head).number
  const sourceBelow = doc.lineAt(formula.to).number - head
  const bottom = sourceBelow * line + picture.offsetHeight
  // A long matrix must not push the cursor itself out at the top.
  return { bottom: Math.min(bottom, view.dom.clientHeight / 2) }
})

/** What scrolls: the editor itself, or the page around it. */
function scroller(view: EditorView): HTMLElement | null {
  let box: HTMLElement | null = view.scrollDOM
  while (box && box.scrollHeight <= box.clientHeight + 1)
    box = box.parentElement
  return box
}

/** For `dispatchTransactions`: applies the transactions, then corrects. */
export function keepCursorInPlace(
  transactions: readonly Transaction[],
  view: EditorView
): void {
  const last = transactions.at(-1)
  const moves =
    last !== undefined &&
    !transactions.some(tr => tr.docChanged) &&
    blocksOf(last.state) !== blocksOf(view.state)
  if (!moves) {
    view.update(transactions)
    return
  }
  const { head } = last.state.selection.main
  const top = () => view.coordsAtPos(head, 1)?.top
  const before = top()
  view.update(transactions)
  const after = top()
  if (before === undefined || after === undefined) return
  const box = scroller(view)
  if (!box) return
  // Where the line was, or the nearest place that can be seen.
  const { top: start, height } = box.getBoundingClientRect()
  const lowest = start + height - 2 * view.defaultLineHeight
  box.scrollTop += after - Math.max(start + 5, Math.min(before, lowest))
}
