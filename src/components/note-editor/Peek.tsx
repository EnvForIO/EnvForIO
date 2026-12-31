/**
 * A piece of a note, only to read: formulas and marks are drawn with the
 * editor's own rules, so it looks as in the note and HTML stays text. Without
 * pictures, and its links lead nowhere.
 */
import { useEffect, useRef } from 'react'
import { syntaxHighlighting } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import 'katex/dist/katex.min.css'
import { citesToRead } from './cite'
import { footnotesToRead } from './footnotes'
import { noteHighlight } from './markdown/highlight'
import { noteLanguage } from './markdown/language'
import { blockPreview } from './preview/blocks'
import { inlinePreview } from './preview/inline'
import './note-editor.css'

const PICTURES = /!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g

export default function Peek({ text }: { text: string }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!box.current) return
    const view = new EditorView({
      parent: box.current,
      state: EditorState.create({
        doc: text.replace(PICTURES, '').trim(),
        extensions: [
          EditorState.readOnly.of(true),
          EditorView.editable.of(false),
          EditorView.lineWrapping,
          noteLanguage,
          syntaxHighlighting(noteHighlight),
          inlinePreview,
          blockPreview,
          citesToRead,
          footnotesToRead,
        ],
      }),
    })
    return () => view.destroy()
  }, [text])
  return <div ref={box} className="note-editor note-peek" />
}
