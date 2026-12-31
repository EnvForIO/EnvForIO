/** Brings a heading into sight and lights it up for a moment. The cursor
 *  stays where it was: one follows a link to read. */
import { forceParsing } from '@codemirror/language'
import { EditorView } from '@codemirror/view'
import { showPlace } from '../footnotes/go'
import { findHeading, headingsOf, PATIENCE } from './find'

/** `written` as in a link. False when there is no such heading. */
export function goToHeading(view: EditorView, written: string): boolean {
  // First, in a step of its own: tables and formulas that are found only now
  // keep the cursor's line in place, and would undo the way there.
  forceParsing(view, view.state.doc.length, PATIENCE)
  const all = headingsOf(view.state)
  const heading = all[findHeading(all, written)]
  if (!heading) return false
  const { from, to } = heading
  const { doc } = view.state
  showPlace(view, { from, to }, null, [], 'start')
  // Again when it is drawn: a fold that this opened has its height by then.
  requestAnimationFrame(() => {
    if (view.dom.isConnected && view.state.doc.eq(doc))
      view.dispatch({
        effects: EditorView.scrollIntoView(from, { y: 'start' }),
      })
  })
  return true
}
