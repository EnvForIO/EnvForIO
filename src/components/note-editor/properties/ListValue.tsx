/**
 * A list of values, or the tags of a note: each is text, with a cross when one
 * points at it. The field behind them adds one: Enter ends it, for a tag also
 * a comma or a space. What is typed there is in the note at once, so it is not
 * lost when one goes away before Enter.
 */
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { EditorView } from '@codemirror/view'
import { XIcon } from '@/components/marks'
import { cn } from '@/lib/utils'
import { host } from '../host'
import { tagKey, tagName } from '../tags/syntax'
import { type Entry, entriesOf, goToText, propertyOf, setEntry } from './change'
import { linkIn } from './link-in'
import { LinkText } from './LinkText'
import { step } from './keys'
import { type Offer, OfferInput } from './OfferInput'
import type { Property } from './read'

/** What a tag is written as in the properties. */
const plainTag = (text: string) => text.trim().replace(/^#/, '')

export function ListValue({
  view,
  property,
  offers,
  isTags,
}: {
  view: EditorView
  property: Property
  offers: readonly Offer[]
  isTags: boolean
}) {
  const { t } = useTranslation()
  const name = property.name.text
  /** What the field holds, and what of it is in the note. */
  const [typed, setTyped] = useState<{ text: string; saved: string | null }>({
    text: '',
    saved: null,
  })
  /** By Escape: what was typed is not meant. */
  const isLeft = useRef(false)
  const entries = entriesOf(property)
  const own =
    typed.saved === null
      ? -1
      : entries.map(({ text }) => text).lastIndexOf(typed.saved)
  const others = entries.filter((_, i) => i !== own)
  const has = (text: string, among: readonly Entry[]) =>
    among.some(entry =>
      isTags ? tagKey(entry.text) === tagKey(text) : entry.text === text
    )

  /** The entries but the one being typed, as the note has them now. */
  const othersNow = (saved: string | null): Entry[] => {
    const now = propertyOf(view, name)
    const all = now ? entriesOf(now) : []
    const at = saved === null ? -1 : all.map(e => e.text).lastIndexOf(saved)
    return all.filter((_, i) => i !== at)
  }
  const put = (text: string, saved: string | null, isTyping: boolean) => {
    const now = propertyOf(view, name)
    const end = now ? entriesOf(now).length : 0
    // One that is new has no quotes yet: "n" needs some, "new" does not.
    setEntry(view, name, end, saved, text, isTyping, 'plain')
    return text === '' ? null : text
  }
  const finish = (text: string, isPicked: boolean) => {
    const said = (isTags ? plainTag(text) : text.trim()).replace(
      isTags ? /\/+$/ : /$^/,
      ''
    )
    const isThere = said !== '' && has(said, othersNow(typed.saved))
    put(isThere ? '' : said, typed.saved, !isPicked)
    setTyped({ text: '', saved: null })
  }
  const type = (next: string) => {
    if (isTags && /[\s,，、]/.test(next)) {
      // One is done; several were pasted.
      let { saved } = typed
      for (const part of next.split(/[\s,，、]+/).map(plainTag)) {
        if (part === '') continue
        put(has(part, othersNow(saved)) ? '' : part, saved, true)
        saved = null
      }
      return setTyped({ text: '', saved: null })
    }
    const text = isTags ? plainTag(next) : next.trim()
    setTyped({ text: next, saved: put(text, typed.saved, true) })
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
        onUndo={() => setTyped({ text: '', saved: null })}
        onBackspace={() => {
          const last = others.at(-1)
          if (last) remove(last)
        }}
        onBlur={() => {
          if (typed.text !== '' && !isLeft.current) finish(typed.text, false)
          isLeft.current = false
        }}
        onEscape={() => {
          isLeft.current = true
          put('', typed.saved, true)
          setTyped({ text: '', saved: null })
          goToText(view)
        }}
      />
    </div>
  )
}
