/**
 * Mounts one CodeMirror view for one note. React only owns the box around
 * it: typing never renders a component.
 */
import { useEffect, useLayoutEffect, useRef } from 'react'
import type { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import 'katex/dist/katex.min.css'
import type { NoteEditorProps } from './host'
import { NoteMenu } from './NoteMenu'
import { applyOutside } from './outside'
import { createState } from './setup'
import { keepCursorInPlace } from './preview/steady'
import './note-editor.css'

export default function Editor(props: NoteEditorProps) {
  const box = useRef<HTMLDivElement>(null)
  const latest = useRef(props)
  const view = useRef<EditorView | null>(null)
  // Kept over an unmount, as React may run an effect twice for one note.
  const state = useRef<EditorState | null>(null)

  // Before the browser handles another key, so none is lost in between.
  const applied = useRef(props.outside?.id)
  useLayoutEffect(() => {
    latest.current = props
    const { outside } = props
    if (!outside || outside.id === applied.current) return
    applied.current = outside.id
    if (view.current) applyOutside(view.current, outside)
  })

  useEffect(() => {
    if (!box.current) return
    const editor = new EditorView({
      parent: box.current,
      state:
        state.current ??
        createState(latest.current.initialText, () => latest.current),
      dispatchTransactions: keepCursorInPlace,
    })
    view.current = editor
    if (latest.current.autoFocus) editor.focus()
    return () => {
      state.current = editor.state
      view.current = null
      editor.destroy()
    }
  }, [])

  return (
    <NoteMenu view={view}>
      <div ref={box} className="note-editor h-full" />
    </NoteMenu>
  )
}
