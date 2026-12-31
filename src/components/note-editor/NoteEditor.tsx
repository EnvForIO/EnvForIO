/**
 * The note editor: plain Markdown that looks finished while it is written,
 * with formulas typed by shortcut (`math/shortcuts.ts`). CodeMirror and KaTeX
 * come in their own chunk, loaded when a note is first opened.
 *
 * Give the parent a height and the editor scrolls inside it; without one it
 * grows with the note and the page scrolls.
 */
import { lazy, Suspense, useRef } from 'react'
import type { NoteEditorProps } from './host'
import type { MarkedProps } from './Marked'
import { PlainNote } from './PlainNote'

const Editor = lazy(() => import('./Editor'))
const Peek = lazy(() => import('./Peek'))
const Marked = lazy(() => import('./Marked'))

export function NoteEditor(props: NoteEditorProps) {
  // The key gives every note its own editor, and so its own history.
  return <OneNote key={props.noteKey} {...props} />
}

function OneNote(props: NoteEditorProps) {
  const { initialText, onChange, onReady } = props
  const latest = useRef(initialText)
  return (
    <PlainNote text={() => latest.current} onReady={onReady}>
      <Suspense fallback={null}>
        <Editor
          {...props}
          onChange={text => {
            latest.current = text
            onChange(text)
          }}
        />
      </Suspense>
    </PlainNote>
  )
}

/** A piece of a note to read, drawn as the editor draws it. */
export function NotePeek({
  text,
  definitions = '',
}: {
  text: string
  /** The commands its formulas need from above it in the note. */
  definitions?: string | undefined
}) {
  return (
    <PlainNote key={text} text={() => text}>
      <Suspense fallback={null}>
        <Peek text={text} definitions={definitions} />
      </Suspense>
    </PlainNote>
  )
}

const textOf = ({ parts }: MarkedProps) =>
  parts
    .flatMap(part => {
      if (part.type === 'Text') return part.pieces.map(({ text }) => text)
      if (part.type === 'Block') return `\n${part.text}\n`
      const cells = part.rows.map(row =>
        row.map(pieces => pieces.map(({ text }) => text).join(' ')).join(' | ')
      )
      return `\n${cells.join('\n')}\n`
    })
    .join('')

/** A note to read, with what was added and taken out marked in it. */
export function MarkedNote(props: MarkedProps) {
  return (
    <PlainNote text={() => textOf(props)}>
      <Suspense fallback={null}>
        <Marked {...props} />
      </Suspense>
    </PlainNote>
  )
}
