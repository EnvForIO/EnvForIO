/** A text put into an editor in place of another: see `open-editors.ts`. */
import { isolateHistory } from '@codemirror/commands'
import { ChangeSet, EditorSelection, Transaction } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { addEquation, startCiting } from './cite/change'
import type { OpenEditor } from './open-editors'
import { lineChanges } from './outside'
import { editAsText, goToText, startAdding } from './properties/change'
import { propertiesOf } from './properties/read'
import { isShownAsText, showText } from './properties/state'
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
  show(from, to) {
    if (!isThere()) return
    const end = view.state.doc.length // it may be shorter by now
    const selection = EditorSelection.range(
      Math.min(from, end),
      Math.min(to, end)
    )
    view.dispatch({
      selection,
      effects: EditorView.scrollIntoView(selection, { y: 'center' }),
    })
    view.focus()
  },
  insert(text) {
    if (!isThere()) return
    view.dispatch({
      ...view.state.replaceSelection(text),
      scrollIntoView: true,
      userEvent: 'input',
    })
    view.focus()
  },
  cite: () => isThere() && startCiting(view),
  addEquation: () => isThere() && addEquation(view),
  properties: {
    shown() {
      if (!isThere() || !propertiesOf(view.state.doc)) return null
      return isShownAsText(view.state) ? 'text' : 'rows'
    },
    add: () => isThere() && startAdding(view),
    showText(on) {
      if (!isThere()) return
      if (on) return editAsText(view)
      view.dispatch({ effects: showText.of(false) })
      goToText(view)
    },
  },
})
