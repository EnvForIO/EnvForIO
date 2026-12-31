/**
 * A text or a number. Each letter goes into the note at once, as in the text
 * itself, so nothing waits here to be lost; Escape brings back what was there.
 */
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PencilIcon } from 'lucide-react'
import type { EditorView } from '@codemirror/view'
import { goToText, propertyOf, setValue } from './change'
import { linkIn } from './link-in'
import { LinkText } from './LinkText'
import { step } from './keys'
import { type Offer, OfferInput } from './OfferInput'
import type { Property } from './read'
import type { Style } from './scalar'

export function TextValue({
  view,
  property,
  offers,
  isNumber,
  onEditing,
}: {
  view: EditorView
  property: Property
  offers: readonly Offer[]
  isNumber: boolean
  /** While one writes, the row stays what it is, whatever the value looks
   *  like for a moment. */
  onEditing: (isEditing: boolean) => void
}) {
  const { t } = useTranslation()
  const name = property.name.text
  const { text } = property.value
  const [draft, setDraft] = useState<string | null>(null)
  const [isEditing, setIsEditing] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const before = useRef<{ text: string; style: Style }>({
    text: '',
    style: 'plain',
  })

  const edit = (isIt: boolean) => {
    setIsEditing(isIt)
    onEditing(isIt)
  }
  const link = isEditing ? null : linkIn(text)
  if (link)
    return (
      <div className="note-property-linked">
        <LinkText view={view} link={link} isStop />
        <button
          type="button"
          className="note-property-edit"
          aria-label={t('properties.edit', { name })}
          onClick={() => {
            edit(true)
            // Once the field is there.
            requestAnimationFrame(() =>
              box.current?.querySelector('textarea')?.focus()
            )
          }}
        >
          <PencilIcon />
        </button>
      </div>
    )

  const write = (next: string, isTyping: boolean) => {
    setDraft(next)
    const { style } = before.current
    setValue(view, name, next.trim(), style, isTyping)
  }
  return (
    <div ref={box} className="contents">
      <OfferInput
        view={view}
        value={draft ?? text}
        offers={offers}
        hasLinks={!isNumber}
        label={name}
        placeholder={t('properties.empty')}
        className={isNumber ? 'tabular-nums' : undefined}
        onFocus={() => {
          // Now, and not as it was drawn: an outside change may be newer.
          const { value } = propertyOf(view, name) ?? property
          before.current = { text: value.text, style: value.style }
          edit(true)
        }}
        onBlur={() => {
          setDraft(null)
          edit(false)
        }}
        onType={next => write(next, true)}
        onUndo={() => setDraft(null)}
        onEnter={(next, isPicked) => {
          if (isPicked) write(next, false)
          setDraft(null)
          const field = box.current?.querySelector('textarea') ?? null
          if (!step(view, field, 1)) goToText(view)
        }}
        onEscape={() => {
          const { text, style } = before.current
          if (draft !== null) setValue(view, name, text, style)
          setDraft(null)
          goToText(view)
        }}
      />
    </div>
  )
}
