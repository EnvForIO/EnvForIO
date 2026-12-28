/**
 * The note editor: plain Markdown that looks finished while it is written,
 * with formulas typed by shortcut (`math/shortcuts.ts`). CodeMirror and KaTeX
 * come in their own chunk, loaded when a note is first opened.
 *
 * Give the parent a height and the editor scrolls inside it; without one it
 * grows with the note and the page scrolls.
 */
import { lazy, Suspense } from 'react'
import type { NoteEditorProps } from './host'

const Editor = lazy(() => import('./Editor'))

export function NoteEditor(props: NoteEditorProps) {
  return (
    <Suspense fallback={null}>
      {/* The key gives every note its own editor, and so its own history. */}
      <Editor key={props.noteKey} {...props} />
    </Suspense>
  )
}
