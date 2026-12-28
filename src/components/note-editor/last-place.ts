/**
 * Where the reader was in each note, for as long as EnvForIO runs: how far
 * it was scrolled, and the cursor.
 */
import {
  EditorSelection,
  type EditorState,
  type StateEffect,
  type Text,
} from '@codemirror/state'
import { EditorView } from '@codemirror/view'

interface LastPlace {
  doc: Text
  selection: EditorSelection
  scroll: StateEffect<unknown>
  top: number // the first character in sight
}

const places = new Map<string, LastPlace>() // by `noteKey`

/** Call while the editor is still on the page: later it is not scrolled. */
export function rememberPlace(noteKey: string, view: EditorView): void {
  const { doc, selection } = view.state
  places.set(noteKey, {
    doc,
    selection,
    scroll: view.scrollSnapshot(),
    top: view.lineBlockAtHeight(view.scrollDOM.scrollTop).from,
  })
}

/** What to start the editor of a note with; null for one not seen before. */
export function lastPlace(noteKey: string, state: EditorState) {
  const last = places.get(noteKey)
  if (!last) return null
  // Another program may have changed it, or made it shorter.
  const end = state.doc.length
  const { anchor, head } = last.selection.main
  const isSame = state.doc.eq(last.doc)
  return {
    state: state.update({
      selection: isSame
        ? last.selection
        : EditorSelection.single(Math.min(anchor, end), Math.min(head, end)),
    }).state,
    scrollTo: isSame
      ? last.scroll
      : EditorView.scrollIntoView(Math.min(last.top, end), { y: 'start' }),
  }
}

/** What to start with to go on after the text `mark` (`startAfter`). */
export function placeAfter(mark: string, state: EditorState) {
  const text = state.doc.toString()
  const at = text.lastIndexOf(mark)
  const cursor = at < 0 ? text.length : at + mark.length
  return {
    state: state.update({ selection: EditorSelection.cursor(cursor) }).state,
    scrollTo: EditorView.scrollIntoView(cursor, { y: 'center' }),
  }
}
