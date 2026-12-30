/** A text put into an editor in place of another: see `open-editors.ts`. */
import { isolateHistory } from '@codemirror/commands'
import { ChangeSet, Transaction } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import type { OpenEditor } from './open-editors'
import { lineChanges } from './outside'
import { wholeText } from './setup'

/** `isThere` tells whether the view is still on the page. */
export const openEditor = (
  view: EditorView,
  isThere: () => boolean
): OpenEditor => ({
  text: () => wholeText(view.state),
  put(text) {
    if (!isThere()) return false
    const now = view.state.doc.toString()
    const next = text.replace(/\r\n?/g, '\n')
    // Only the lines that differ, so the cursor and the rest stay in place.
    const changes = ChangeSet.of(lineChanges(now, next), now.length)
    if (changes.empty) return true
    let first = 0
    changes.iterChanges((_from, _to, from) => (first ||= from))
    view.dispatch({
      changes,
      effects: EditorView.scrollIntoView(first, { y: 'center' }),
      annotations: [
        isolateHistory.of('full'), // apart from what was typed just before
        Transaction.userEvent.of('input.restore'),
      ],
    })
    return true
  },
  focus: () => view.focus(),
})
