/**
 * A list of values, or the tags of a note: each is text, with a cross when one
 * points at it. The field behind them adds one: Enter ends it, for a tag also
 * a comma or a space. What is typed there is in the note at once, so it is not
 * lost when one goes away before Enter.
 */
import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { EditorView } from '@codemirror/view'
import { XIcon } from '@/components/marks'
import { cn } from '@/lib/utils'
import { host } from '../host'
import { tagKey, tagName } from '../tags/syntax'
import { type Entry, entriesOf, goToText, propertyOf, setEntry } from './change'
import { linkIn } from './link-in'
import { LinkText } from './LinkText'
import { isInTop, tellMine } from './meanwhile'
import { step } from './keys'
import { type Offer, OfferInput } from './OfferInput'
import type { Property } from './read'

/** What a tag is written as in the properties. */
const plainTag = (text: string) => text.trim().replace(/^#/, '')

interface Typed {
  text: string
  /** `twins`: how many others say the same, so that none of these is taken for
   *  it when another program has taken it out. */
  saved: string | null
  twins: number
}
const NOTHING: Typed = { text: '', saved: null, twins: 0 }

/** The number of the entry being typed; -1 when it is not in the list. */
function ownIn(entries: readonly Entry[], { saved, twins }: Typed): number {
  const same = entries.flatMap(({ text }, i) => (text === saved ? [i] : []))
  return same.length > twins ? (same.at(-1) ?? -1) : -1
}

export function ListValue({
  view,
  property,
  offers,
  isTags,
  isGone,
  onEditing,
}: {
  view: EditorView
  property: Property
  offers: readonly Offer[]
  isTags: boolean
  /** Another program took the list out while one wrote here. */
  isGone: boolean
  onEditing: (isEditing: boolean) => void
}) {
  const { t } = useTranslation()
  const name = property.name.text
  const clean = (text: string) =>
    isTags ? plainTag(text).replace(/\/+$/, '') : text.trim()
  /** What the field holds, and what of it is in the note. */
  const [typed, setTyped] = useState<Typed>(NOTHING)
  // It became a text or a map, and this field goes with it.
  const typing = useRef('')
  useLayoutEffect(() => {
    typing.current = clean(typed.text)
  })
  useLayoutEffect(
    () => () => {
      const mine = typing.current
      if (mine === '') return
      queueMicrotask(() => {
        if (view.dom.isConnected && !isInTop(view.state.doc, mine))
          tellMine(view, name, mine)
      })
    },
    [view, name]
  )
  /** By Escape: what was typed is not meant. */
  const isLeft = useRef(false)
  const entries = isGone ? [] : entriesOf(property)
  const own = ownIn(entries, typed)
  const others = entries.filter((_, i) => i !== own)
  const has = (text: string, among: readonly Entry[]) =>
    among.some(entry =>
      isTags ? tagKey(entry.text) === tagKey(text) : entry.text === text
    )

  /** Puts `text` in place of what was typed so far, in the list as the note
   *  has it now. `once`: not when another one says the same. */
  const put = (
    text: string,
    last: Typed,
    once: boolean,
    isTyping: boolean
  ): Typed => {
    const now = propertyOf(view, name)
    const all = now ? entriesOf(now) : []
    const at = ownIn(all, last)
    const others = all.filter((_, i) => i !== at)
    const said = once && has(text, others) ? '' : text
    const was = at < 0 ? null : last.saved
    if (said !== '' || was !== null)
      // One that is new has no quotes yet: "n" needs some, "new" does not.
      setEntry(view, name, all.length, was, said, isTyping, 'plain')
    const twins = others.filter(entry => entry.text === said).length
    return { text, saved: said === '' ? null : said, twins }
  }
  const finish = (text: string, isPicked: boolean) => {
    if (clean(text) !== '') put(clean(text), typed, true, !isPicked)
    setTyped(NOTHING)
  }
  const type = (next: string) => {
    if (!isTags || !/[\s,，、]/.test(next)) {
      const text = isTags ? plainTag(next) : next.trim()
      return setTyped({ ...put(text, typed, false, true), text: next })
    }
    // One is done; several were pasted.
    let last = typed
    for (const part of next.split(/[\s,，、]+/).map(plainTag)) {
      if (part === '') continue
      put(part, last, true, true)
      last = NOTHING
    }
    setTyped(NOTHING)
  }
  const remove = (entry: Entry) =>
    setEntry(view, name, entries.indexOf(entry), entry.text, '')

  const { openTag } = host(view.state)
  const said = ({ text }: Entry) => {
    const link = isTags ? null : linkIn(text)
    if (link) return <LinkText view={view} link={link} />
    if (!isTags) return <span>{text}</span>
    const tag = tagName(text)
    if (!tag || !openTag)
      return (
        <span
          className={cn(!tag && 'note-property-no-tag')}
          data-tip={tag ? undefined : t('properties.noTag')}
        >
          {text}
        </span>
      )
    return (
      <button
        type="button"
        className="note-tag"
        data-tip={t('noteTags.showNotes')}
        onClick={() => openTag(tag)}
      >
        #{tag}
      </button>
    )
  }

  return (
    <div
      className={cn('note-property-list', isTags && 'note-property-tags')}
      // Beside them is the field, too.
      onClick={e => {
        if (e.target === e.currentTarget)
          e.currentTarget.querySelector('textarea')?.focus()
      }}
    >
      {others.map((entry, i) => (
        <span key={`${i} ${entry.text}`} className="note-property-entry">
          {said(entry)}
          <button
            type="button"
            className="note-property-remove"
            aria-label={t('properties.removeValue', { value: entry.text })}
            onClick={() => remove(entry)}
          >
            <XIcon className="size-3" />
          </button>
        </span>
      ))}
      <OfferInput
        view={view}
        value={typed.text}
        offers={offers.filter(({ value }) => !has(value, others))}
        hasLinks={!isTags}
        label={t('properties.addTo', { name })}
        placeholder={
          entries.length === 0 ? t('properties.empty') : t('properties.more')
        }
        className={cn(entries.length > 0 && 'note-property-more')}
        onType={type}
        onEnter={(text, isPicked) => {
          if (text.trim() !== '') return finish(text, isPicked)
          const field = document.activeElement
          if (!step(view, field, 1)) goToText(view)
        }}
        onUndo={() => setTyped(NOTHING)}
        onBackspace={() => {
          const last = others.at(-1)
          if (last) remove(last)
        }}
        onFocus={() => onEditing(true)}
        onBlur={() => {
          const mine = clean(typed.text)
          if (mine !== '' && !isLeft.current) {
            // Taken out by somebody else, it does not come back by itself.
            if (typed.saved === null || own >= 0) finish(typed.text, false)
            else tellMine(view, name, mine)
          }
          setTyped(NOTHING)
          isLeft.current = false
          onEditing(false)
        }}
        onEscape={() => {
          isLeft.current = true
          put('', typed, false, true)
          setTyped(NOTHING)
          goToText(view)
        }}
      />
    </div>
  )
}
