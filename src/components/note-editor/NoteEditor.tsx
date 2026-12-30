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
import type { MarkedProps } from './Marked'

const Editor = lazy(() => import('./Editor'))
const Peek = lazy(() => import('./Peek'))
const Marked = lazy(() => import('./Marked'))

export function NoteEditor(props: NoteEditorProps) {
  return (
    <Suspense fallback={null}>
      {/* The key gives every note its own editor, and so its own history. */}
      <Editor key={props.noteKey} {...props} />
    </Suspense>
  )
}

/** A piece of a note to read, drawn as the editor draws it. */
export function NotePeek({ text }: { text: string }) {
  return (
    <Suspense fallback={null}>
      <Peek key={text} text={text} />
    </Suspense>
  )
}

/** A note to read, with what was added and taken out marked in it. */
export function MarkedNote(props: MarkedProps) {
  return (
    <Suspense fallback={null}>
      <Marked {...props} />
    </Suspense>
  )
}
