/**
 * Mounts one CodeMirror view for one note. React only owns the box around
 * it: typing never renders a component.
 */
import { useEffect, useLayoutEffect, useRef } from 'react'
import type { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import 'katex/dist/katex.min.css'
import type { NoteEditorProps } from './host'
import { lastPlace, placeAfter, rememberPlace } from './last-place'
import { LinkPreview } from './LinkPreview'
import { NoteMenu } from './NoteMenu'
import { addEditor } from './open-editors'
import { applyOutside } from './outside'
import { openEditor } from './replace'
import { createState } from './setup'
import { keepCursorInPlace } from './preview/steady'
import { widthKeeper } from './preview/width'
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

  // A layout effect: its end comes while the editor is still on the page.
  useLayoutEffect(
    () => () => {
      const { noteKey, keepsPlace } = latest.current
      if (keepsPlace && view.current) rememberPlace(noteKey, view.current)
    },
    []
  )

  useEffect(() => {
    if (!box.current) return
    const fresh =
      state.current ??
      createState(latest.current.initialText, () => latest.current)
    const { noteKey, keepsPlace, startAfter } = latest.current
    const last =
      startAfter != null
        ? placeAfter(startAfter, fresh)
        : keepsPlace
          ? lastPlace(noteKey, fresh)
          : null
    const editor = new EditorView({
      parent: box.current,
      state: last?.state ?? fresh,
      scrollTo: last?.scrollTo,
      dispatchTransactions: keepCursorInPlace,
    })
    view.current = editor
    const isThere = () => view.current === editor
    const forget = keepsPlace && addEditor(noteKey, openEditor(editor, isThere))
    // Back in a note (Alt+Left): the typing goes on, unless in another field.
    const isBack = last !== null && document.activeElement === document.body
    if (latest.current.autoFocus || startAfter != null || isBack) editor.focus()
    latest.current.onReady?.({
      keepInSight: widthKeeper(editor),
      focus: toWrite => {
        if (toWrite) editor.focus()
        else editor.scrollDOM.focus({ preventScroll: true })
      },
    })
    return () => {
      state.current = editor.state
      view.current = null
      if (forget) forget()
      editor.destroy()
    }
  }, [])

  // Asked for another place in the note that is open already.
  const { startAfter } = props
  const startedAfter = useRef(startAfter)
  useEffect(() => {
    if (startAfter === startedAfter.current) return
    startedAfter.current = startAfter
    const editor = view.current
    if (!editor || startAfter == null) return
    const { state, scrollTo } = placeAfter(startAfter, editor.state)
    editor.dispatch({ selection: state.selection, effects: scrollTo })
    editor.focus()
  }, [startAfter])

  return (
    <LinkPreview view={view} preview={props.previewLink}>
      <NoteMenu view={view}>
        <div ref={box} className="note-editor h-full" />
      </NoteMenu>
    </LinkPreview>
  )
}
