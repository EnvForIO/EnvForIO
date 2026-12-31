/**
 * A field that looks like text and offers what is in use while one types:
 * values, tags, names of properties, and notes behind `[[`. They come with the
 * first letter, or with Alt+Down. Nothing is picked until an arrow or the mouse
 * does, so Enter and Tab keep what was typed.
 *
 * What an input method is still making is not reported: `onType` comes when
 * the word is there.
 */
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { redo, undo } from '@codemirror/commands'
import type { EditorView } from '@codemirror/view'
import { Floating } from '@/components/ui/floating'
import { isEnter } from '@/lib/keys'
import { cn } from '@/lib/utils'
import { host, type LinkSuggestion } from '../host'
import { step } from './keys'
import { placeIn } from './merge'
import { afterClick } from './press'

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
  /** `before`: what the field said when this was begun, for an input method
   *  some time ago. */
  onType: (text: string, before: string) => void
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
  const began = useRef('') // what was there before an input method's word
  const [isWriting, setIsWriting] = useState(false)

  const text = made ?? value
  const search = hasLinks ? /^\[\[([^\]|]*)$/.exec(text)?.[1] : undefined
  const isLink = search !== undefined
  const offers = !isOpen ? [] : isLink ? links : fits(text, props.offers)
  const lit = moved ?? -1

  // Another value from outside: the cursor stays at its letters.
  const shown = useRef({ text, from: text.length, to: text.length })
  useLayoutEffect(() => {
    const last = shown.current
    if (last.text === text) return
    shown.current = { ...last, text }
    if (!box || document.activeElement !== box) return
    box.setSelectionRange(
      placeIn(last.from, last.text, text),
      placeIn(last.to, last.text, text)
    )
  }, [text, box])

  const type = (next: string, before = value) => {
    setIsOpen(true)
    setMoved(null)
    props.onType(next, before)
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
      if (e.altKey && by > 0) {
        e.preventDefault()
        setIsOpen(true)
        return setMoved(0)
      }
      if (offers.length > 0 && (by > 0 || lit >= 0)) {
        e.preventDefault()
        // Up from the first one is back in the field.
        return setMoved(lit + by < 0 ? null : (lit + by) % offers.length)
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
        className={cn(
          'note-property-input',
          isWriting && 'note-property-writing',
          props.className
        )}
        onChange={e => {
          const next = e.target.value.replace(/\s*\n\s*/g, ' ')
          shown.current = {
            text: next,
            from: e.target.selectionStart,
            to: e.target.selectionEnd,
          }
          if ((e.nativeEvent as InputEvent).isComposing) setMade(next)
          else {
            setMade(null)
            type(next)
          }
        }}
        onSelect={e => {
          const { value, selectionStart, selectionEnd } = e.currentTarget
          if (value === shown.current.text)
            shown.current = {
              text: value,
              from: selectionStart,
              to: selectionEnd,
            }
        }}
        onCompositionStart={() => {
          began.current = value
        }}
        onCompositionEnd={e => {
          setMade(null)
          type(e.currentTarget.value.replace(/\s*\n\s*/g, ' '), began.current)
        }}
        onKeyDown={onKeyDown}
        onFocus={() => {
          setIsWriting(true)
          if (!isWriting) props.onFocus?.()
        }}
        onBlur={() => {
          setIsOpen(false)
          setMoved(null)
          afterClick(() => {
            if (box !== null && document.activeElement === box) return
            setIsWriting(false)
            props.onBlur?.()
          })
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
