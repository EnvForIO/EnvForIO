/**
 * A field that looks like text and offers what is in use while one types:
 * values, tags, names of properties, and notes behind `[[`. Nothing is picked
 * until an arrow or the mouse does, so Enter keeps what was typed; only a
 * link has its first one lit, as in the text.
 *
 * What an input method is still making is not reported: `onType` comes when
 * the word is there.
 */
import { useId, useRef, useState } from 'react'
import { redo, undo } from '@codemirror/commands'
import type { EditorView } from '@codemirror/view'
import { Floating } from '@/components/ui/floating'
import { isEnter } from '@/lib/keys'
import { cn } from '@/lib/utils'
import { host, type LinkSuggestion } from '../host'
import { step } from './keys'

const MOST = 8

export interface Offer {
  value: string
  label?: string
  about?: string
}

export interface OfferInputProps {
  view: EditorView
  value: string
  offers: readonly Offer[]
  /** `[[` offers the notes to link to. */
  hasLinks?: boolean
  label: string
  placeholder?: string
  className?: string
  /** With the arrows one gets here from the other rows. */
  isStop?: boolean
  onType: (text: string) => void
  /** Enter, or one was picked: `text` is all there is now. */
  onEnter: (text: string, isPicked: boolean) => void
  onEscape: () => void
  /** Undo or Redo changed the note: what it says counts again. */
  onUndo?: () => void
  /** Backspace with nothing left to delete. */
  onBackspace?: () => void
  onFocus?: () => void
  onBlur?: () => void
}

const fits = (typed: string, offers: readonly Offer[]): Offer[] => {
  const key = typed.trim().toLowerCase()
  const has = offers.filter(({ value }) => {
    const own = value.toLowerCase()
    return own !== key && own.includes(key)
  })
  const starts = ({ value }: Offer) => value.toLowerCase().startsWith(key)
  return [...has.filter(starts), ...has.filter(o => !starts(o))].slice(0, MOST)
}

export function OfferInput(props: OfferInputProps) {
  const { view, value, label, placeholder, hasLinks, isStop = true } = props
  const id = useId()
  const [box, setBox] = useState<HTMLTextAreaElement | null>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [moved, setMoved] = useState<number | null>(null)
  const [links, setLinks] = useState<Offer[]>([])
  const [made, setMade] = useState<string | null>(null) // by an input method
  const asked = useRef('')

  const text = made ?? value
  const search = hasLinks ? /^\[\[([^\]|]*)$/.exec(text)?.[1] : undefined
  const isLink = search !== undefined
  const offers = !isOpen ? [] : isLink ? links : fits(text, props.offers)
  const lit = moved ?? (isLink && offers.length > 0 ? 0 : -1)

  const type = (next: string) => {
    setIsOpen(true)
    setMoved(null)
    props.onType(next)
    const query = hasLinks ? /^\[\[([^\]|]*)$/.exec(next)?.[1] : undefined
    asked.current = next
    if (query === undefined) return
    const offer = ({ label, insert, about }: LinkSuggestion): Offer => ({
      value: `[[${insert}]]`,
      label,
      about,
    })
    host(view.state)
      .suggestLinks(query.trim())
      .then(found => {
        if (asked.current === next) setLinks(found.slice(0, MOST).map(offer))
      })
      .catch(() => setLinks([])) // it can still be typed by hand
  }
  const pick = (offer: Offer) => {
    setIsOpen(false)
    setMoved(null)
    props.onEnter(offer.value, true)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    const isMod = (e.ctrlKey || e.metaKey) && !e.altKey
    const key = e.key.toLowerCase()
    if (isMod && (key === 'z' || key === 'y')) {
      // All that was typed is in the note already, and its history has it.
      e.preventDefault()
      if (key === 'y' || e.shiftKey) redo(view)
      else undo(view)
      return props.onUndo?.()
    }
    const picked = offers[lit]
    if (isEnter(e) || (e.key === 'Tab' && picked && !e.shiftKey)) {
      e.preventDefault()
      if (picked) pick(picked)
      else {
        setIsOpen(false)
        props.onEnter(text, false)
      }
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (offers.length > 0 && text !== '') setIsOpen(false)
      else props.onEscape()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const by = e.key === 'ArrowDown' ? 1 : -1
      if (offers.length > 0) {
        e.preventDefault()
        const next = lit < 0 && by < 0 ? offers.length - 1 : lit + by
        setMoved((next + offers.length) % offers.length)
        return
      }
      // A long value has lines of its own to go through.
      const { selectionStart, scrollHeight, clientHeight } = e.currentTarget
      const isLong = clientHeight > 40 || scrollHeight > clientHeight + 4
      const edge = by > 0 ? text.length : 0
      if (isLong && selectionStart !== edge) return
      e.preventDefault()
      if (!step(view, e.currentTarget, by)) props.onEscape()
    } else if (e.key === 'Backspace' && text === '') {
      if (!props.onBackspace) return
      e.preventDefault()
      props.onBackspace()
    }
  }

  return (
    <>
      <textarea
        ref={setBox}
        data-stop={isStop || undefined}
        rows={1}
        role="combobox"
        aria-expanded={offers.length > 0}
        aria-controls={`${id}-list`}
        aria-activedescendant={lit < 0 ? undefined : `${id}-${lit}`}
        aria-label={label}
        placeholder={placeholder}
        value={text}
        spellCheck={false}
        className={cn('note-property-input', props.className)}
        onChange={e => {
          const next = e.target.value.replace(/\s*\n\s*/g, ' ')
          if ((e.nativeEvent as InputEvent).isComposing) setMade(next)
          else {
            setMade(null)
            type(next)
          }
        }}
        onCompositionEnd={e => {
          setMade(null)
          type(e.currentTarget.value)
        }}
        onKeyDown={onKeyDown}
        onFocus={() => {
          setIsOpen(value === '')
          props.onFocus?.()
        }}
        onBlur={() => {
          setIsOpen(false)
          setMoved(null)
          props.onBlur?.()
        }}
      />
      {box && offers.length > 0 && (
        <Floating
          anchor={box}
          align="start"
          gap={4}
          id={`${id}-list`}
          role="listbox"
          aria-label={label}
          className="note-property-offers"
        >
          {offers.map((offer, i) => (
            <div
              key={offer.value}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === lit}
              // The cursor stays in the field.
              onPointerDown={e => e.preventDefault()}
              onClick={() => pick(offer)}
            >
              <span className="truncate">{offer.label ?? offer.value}</span>
              {offer.about && <small>{offer.about}</small>}
            </div>
          ))}
        </Floating>
      )}
    </>
  )
}
