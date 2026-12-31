/**
 * Mounts one CodeMirror view for one note. React only owns the box around
 * it: typing never renders a component.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import 'katex/dist/katex.min.css'
import { aroundNoteText } from '@/lib/note-text'
import { CitePreview } from './cite/CitePreview'
import { PictureDialog } from './code/PictureDialog'
import { openFind, stepOrAsk } from './find'
import { openWith } from './find/actions'
import { FindField } from './find/FindField'
import { goToHeading } from './headings/go'
import type { NoteEditorProps } from './host'
import { lastPlace, placeAfter, rememberPlace } from './last-place'
import { LinkPreview } from './LinkPreview'
import { NoteMenu } from './NoteMenu'
import { addEditor } from './open-editors'
import { outlineOf } from './outline/watch'
import { applyOutside } from './outside'
import { openEditor } from './replace'
import { createState, wholeText } from './setup'
import { SelectTools } from './select-tools/SelectTools'
import { TableTools } from './table/TableTools'
import { dayBegan, writeTypedDays } from './todos'
import { DayMenu } from './todos/DayMenu'
import { keepCursorInPlace } from './preview/steady'
import { PropertyRows } from './properties/PropertyRows'
import { inPlace } from './properties/steps'
import { widthKeeper } from './preview/width'
import { wordsOf } from './words/watch'
import './note-editor.css'

export default function Editor(props: NoteEditorProps) {
  const box = useRef<HTMLDivElement>(null)
  const latest = useRef(props)
  const view = useRef<EditorView | null>(null)
  const [drawn, setDrawn] = useState<EditorView | null>(null)
  /** While drawing: then `PlainNote` shows the text, and the page stays. */
  const [failure, setFailure] = useState<Error | null>(null)
  if (failure) throw failure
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
      dispatchTransactions: (given, view) => {
        const transactions = inPlace(given)
        try {
          keepCursorInPlace(transactions, view)
        } catch (error) {
          // What was typed last is in the text, though not on the page.
          const last = transactions.at(-1)
          if (last && transactions.some(tr => tr.docChanged))
            latest.current.onChange(wholeText(last.state))
          setFailure(error instanceof Error ? error : new Error(String(error)))
        }
      },
    })
    view.current = editor
    setDrawn(editor)
    const isThere = () => view.current === editor
    const forget = keepsPlace && addEditor(noteKey, openEditor(editor, isThere))
    // Back in a note (Alt+Left): the typing goes on, unless in another field.
    const isBack = last !== null && document.activeElement === document.body
    if (latest.current.autoFocus || startAfter != null || isBack) editor.focus()
    const keepInSight = widthKeeper(editor)
    const leave = aroundNoteText(change => keepInSight(change, null))
    latest.current.onReady?.({
      keepInSight,
      focus: toWrite => {
        if (toWrite) editor.focus()
        else editor.scrollDOM.focus({ preventScroll: true })
      },
      ...outlineOf(editor),
      words: wordsOf(editor),
      find: replaces => void openFind(editor, replaces),
      findNext: by => void stepOrAsk(editor, by),
    })
    return () => {
      writeTypedDays(editor, true)
      state.current = editor.state
      view.current = null
      setDrawn(null)
      if (forget) forget()
      leave()
      editor.destroy()
    }
  }, [])

  // A note became a template, or what is one was not known before.
  const { fields } = props
  useEffect(() => view.current?.dispatch({}), [fields])
  const { today } = props
  useEffect(() => {
    view.current?.dispatch({ effects: dayBegan.of(null) })
  }, [today])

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

  const { find } = props
  useEffect(() => {
    if (find && drawn) openWith(drawn, find.text)
  }, [find, drawn])

  // After the effect that makes the editor, so also in a note just opened.
  const { heading } = props
  useEffect(() => {
    if (!view.current || !heading) return
    const isThere = goToHeading(view.current, heading.written)
    latest.current.onHeadingShown?.(heading.written, isThere)
  }, [heading])

  return (
    <LinkPreview view={view} preview={props.previewLink}>
      {drawn && <FindField view={drawn} />}
      <CitePreview view={view}>
        <NoteMenu view={view}>
          <div ref={box} className="note-editor h-full" />
        </NoteMenu>
      </CitePreview>
      {drawn && <PropertyRows view={drawn} />}
      {drawn && <TableTools view={drawn} />}
      {drawn && <SelectTools view={drawn} />}
      {drawn && <DayMenu view={drawn} />}
      {drawn && <PictureDialog view={drawn} />}
    </LinkPreview>
  )
}
