/** The row for a new property: first its name, then the cursor goes to its
 *  value. Left with a name in it, it makes the property all the same. */
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import type { EditorView } from '@codemirror/view'
import type { PropertyUse } from '@/lib/tauri-bindings'
import { addProperty, editAsText, stopAdding } from './change'
import { OfferInput } from './OfferInput'

export function NewRow({
  view,
  uses,
  onAdded,
}: {
  view: EditorView
  uses: readonly PropertyUse[] // those the note does not have
  onAdded: (name: string) => void
}) {
  const { t } = useTranslation()
  const box = useRef<HTMLDivElement>(null)
  const [text, setText] = useState('')
  const isDone = useRef(false)

  const add = (said: string): string | null => {
    // "status:" is typed by habit.
    const name = said.trim().replace(/\s*[:：]$/, '')
    if (isDone.current || name === '') return null
    isDone.current = true
    const kind = uses.find(use => use.name === name)?.kind
    return addProperty(view, name, kind === 'Checkbox' ? 'false' : '')
  }
  const leave = (said: string) => {
    add(said)
    if (view.dom.isConnected) stopAdding(view)
  }

  useEffect(() => {
    // The box may not be on the page yet: its place is drawn by CodeMirror.
    const frame = requestAnimationFrame(() =>
      box.current?.querySelector('textarea')?.focus()
    )
    return () => cancelAnimationFrame(frame)
  }, [])

  // The note is closed: this runs while its editor is still there.
  const keep = useEffectEvent(() => void add(text))
  useLayoutEffect(() => () => keep(), [])

  return (
    <div ref={box} className="note-property note-property-new">
      <OfferInput
        view={view}
        value={text}
        offers={uses.map(({ name }) => ({ value: name }))}
        label={t('properties.name')}
        placeholder={t('properties.name')}
        onType={setText}
        onEnter={said => {
          const name = add(said)
          if (name === null) {
            stopAdding(view)
            // Among properties that are only text it is a new line of these.
            return said.trim() === '' ? view.focus() : editAsText(view)
          }
          stopAdding(view)
          onAdded(name)
        }}
        // Another window in front is no reason to end it.
        onBlur={() => document.hasFocus() && !isDone.current && leave(text)}
        onEscape={() => {
          isDone.current = true
          stopAdding(view)
          view.focus()
        }}
      />
    </div>
  )
}
