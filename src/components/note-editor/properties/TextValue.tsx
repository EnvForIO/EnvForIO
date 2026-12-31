/**
 * A text or a number. Each letter goes into the note at once, as in the text
 * itself, so nothing waits here to be lost; Escape brings back what was there.
 * What another program writes meanwhile shows at once and is gone on with, so
 * neither takes the place of the other unseen.
 */
import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PencilIcon } from 'lucide-react'
import type { EditorView } from '@codemirror/view'
import { goToText, propertyOf, setValue } from './change'
import { linkIn } from './link-in'
import { LinkText } from './LinkText'
import { isInTop, tellMine } from './meanwhile'
import { added, merged } from './merge'
import { step } from './keys'
import { type Offer, OfferInput } from './OfferInput'
import type { Property } from './read'
import type { Style } from './scalar'

export function TextValue({
  view,
  property,
  offers,
  isNumber,
  isGone,
  onEditing,
}: {
  view: EditorView
  property: Property
  offers: readonly Offer[]
  isNumber: boolean
  /** Another program took it out while one wrote here. */
  isGone: boolean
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
  /** The value before one wrote, with its quotes, and as one wrote it last. */
  const own = useRef<{ before: string; last: string; style: Style }>({
    before: '',
    last: '',
    style: 'plain',
  })
  const see = ({ value }: Property) => {
    const { text, style } = value
    own.current = { before: text, last: text, style }
  }
  const lost = () => {
    const { before, last } = own.current
    return added(before, last)
  }

  // Changed by somebody else: from now on that is what was there before.
  useLayoutEffect(() => {
    if (!isEditing || isGone || text === own.current.last) return
    const words = lost()
    if (words !== '' && !text.includes(words))
      tellMine(view, name, own.current.last)
    see(property)
  })
  // It became something else than a text, and this field goes.
  const isWriting = useRef(false)
  useLayoutEffect(
    () => () => {
      const words = lost()
      const { last } = own.current
      if (!isWriting.current || words === '') return
      queueMicrotask(() => {
        if (view.dom.isConnected && !isInTop(view.state.doc, words))
          tellMine(view, name, last)
      })
    },
    [view, name]
  )

  const edit = (isIt: boolean) => {
    setIsEditing(isIt)
    isWriting.current = isIt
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

  // A space at the end is not in the note.
  const shown =
    draft !== null && (isGone || draft.trim() === text) ? draft : text

  const write = (next: string, before: string, isTyping: boolean) => {
    const now = propertyOf(view, name)
    const isValue = now && now.kind !== 'list' && now.kind !== 'source'
    // An input method can have begun before the other program wrote.
    const said =
      isValue && now.value.text !== before.trim()
        ? merged(before.trim(), next.trim(), now.value.text)
        : next
    if (said === null) {
      setDraft(null)
      return tellMine(view, name, next.trim())
    }
    setDraft(said)
    setValue(view, name, said.trim(), own.current.style, isTyping)
    own.current.last = propertyOf(view, name)?.value.text ?? said.trim()
  }
  return (
    <div ref={box} className="contents">
      <OfferInput
        view={view}
        value={shown}
        offers={offers}
        hasLinks={!isNumber}
        label={name}
        placeholder={t('properties.empty')}
        className={isNumber ? 'tabular-nums' : undefined}
        onFocus={() => {
          // Now, and not as it was drawn: an outside change may be newer.
          see(propertyOf(view, name) ?? property)
          edit(true)
        }}
        onBlur={() => {
          if (isGone && lost() !== '') tellMine(view, name, own.current.last)
          setDraft(null)
          edit(false)
        }}
        onType={(next, before) => write(next, before, true)}
        onUndo={() => {
          setDraft(null)
          const now = propertyOf(view, name)
          if (now) own.current.last = now.value.text
        }}
        onEnter={(next, isPicked) => {
          if (isPicked) write(next, shown, false)
          setDraft(null)
          const field = box.current?.querySelector('textarea') ?? null
          if (!step(view, field, 1)) goToText(view)
        }}
        onEscape={() => {
          const { before, last, style } = own.current
          if (!isGone && last !== before) setValue(view, name, before, style)
          own.current.last = before
          setDraft(null)
          goToText(view)
        }}
      />
    </div>
  )
}
