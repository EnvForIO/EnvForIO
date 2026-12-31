/**
 * Undo takes back a footnote that was typed here, but not what another
 * program has put into its words meanwhile. That must not end up in whatever
 * stands above, such as the last row of a table: it stays a footnote.
 *
 * Right after the undo, as no filter sees the steps of the history.
 */
import { type ChangeSpec, MapMode, Transaction } from '@codemirror/state'
import { EditorView, type ViewUpdate } from '@codemirror/view'
import { structure } from '../table/guard'
import { allFootnotes, footnotesOf } from './find'

/** What is missing around words that lost their "[^1]:". */
function heads({ startState, state, changes }: ViewUpdate): ChangeSpec[] {
  const { doc } = state
  const missing: ChangeSpec[] = []
  const { texts } = allFootnotes(startState) ?? footnotesOf(startState)
  for (const { key, from, to } of texts.values()) {
    // The ^ of its label is still there.
    if (changes.mapPos(from + 1, 1, MapMode.TrackAfter) !== null) continue
    const start = changes.mapPos(from, -1)
    const end = changes.mapPos(to, 1)
    if (doc.sliceString(start, end).trim() === '') continue
    // An empty line above and below, as far as there is none.
    const above = /\n*$/.exec(doc.sliceString(0, start))?.[0].length ?? 0
    const below = /^\n*/.exec(doc.sliceString(end))?.[0].length ?? 0
    const before = start === 0 ? 0 : Math.max(0, 2 - above)
    const after = end === doc.length ? 0 : Math.max(0, 2 - below)
    const insert = `${'\n'.repeat(before)}[^${key}]: `
    missing.push({ from: start, insert })
    missing.push({ from: end, insert: '\n'.repeat(after) })
  }
  return missing
}

export const undoneFootnotes = EditorView.updateListener.of(update => {
  const { transactions, view, state } = update
  if (!transactions.some(tr => tr.docChanged && tr.isUserEvent('undo'))) return
  const missing = heads(update)
  if (missing.length === 0) return
  queueMicrotask(() => {
    if (!view.dom.isConnected || view.state.doc !== state.doc) return
    view.dispatch({
      changes: missing,
      annotations: [structure.of(true), Transaction.addToHistory.of(false)],
      userEvent: 'input',
    })
  })
})
