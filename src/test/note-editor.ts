/** Typing into the note editor, which is not a text field, in a test. */
import { act } from 'react'
import { EditorView } from '@codemirror/view'
import { screen } from '@testing-library/react'

export async function findNoteEditor(): Promise<EditorView> {
  await import('@/components/note-editor/Editor') // can take longer than a query waits
  const text = await screen.findByRole('textbox', { name: 'Note' })
  const view = EditorView.findFromDOM(text)
  if (!view) throw new Error('No editor there')
  return view
}

/** Puts `text` in the place of all there is. */
export const writeNote = (view: EditorView, text: string) =>
  act(() =>
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: text },
    })
  )
