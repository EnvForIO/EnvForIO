/**
 * The rows of the properties, drawn into the box that stands in place of their
 * text (`state.ts`).
 */
import { useEffect, useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import type { EditorView } from '@codemirror/view'
import type { PropertyUse, TagUse } from '@/lib/tauri-bindings'
import { host } from '../host'
import { useWatched } from '../watched'
import { type Chosen, editAsText, isTagsName, startAdding } from './change'
import { NewRow } from './NewRow'
import type { Offer } from './OfferInput'
import type { Property } from './read'
import { Row } from './Row'
import { boxOf, rowsOf, type Shown } from './state'

export function PropertyRows({ view }: { view: EditorView }) {
  const shown = useWatched(rowsOf(view))
  if (!shown || (!shown.top && !shown.isAdding)) return null
  return createPortal(<Rows view={view} {...shown} />, boxOf(view))
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/** What the other notes have, read again for each new row. */
function useInUse(view: EditorView, isAdding: Shown['isAdding']) {
  const [uses, setUses] = useState<PropertyUse[]>([])
  const [tags, setTags] = useState<TagUse[]>([])
  useEffect(() => {
    const { properties, tagsInUse } = host(view.state)
    // Without them everything can still be typed.
    properties?.inUse().then(setUses, () => undefined)
    tagsInUse?.().then(setTags, () => undefined)
  }, [view, isAdding])
  return { uses, tags }
}

function Rows({ view, top, isAdding }: Shown & { view: EditorView }) {
  const { t } = useTranslation()
  useLayoutEffect(() => void (boxOf(view).style.minHeight = ''), [view])
  const { uses, tags } = useInUse(view, isAdding)
  /** What an empty property is to be, by its name: YAML cannot say it. */
  const [kinds, setKinds] = useState<ReadonlyMap<string, Chosen>>(new Map())
  const properties = top?.properties ?? []
  /** The one somebody writes in, as it was then. */
  const [held, setHeld] = useState<{ row: Property; index: number } | null>(
    null
  )
  const isGone =
    held !== null &&
    !properties.some(({ name }) => name.text === held.row.name.text)
  const rows = isGone
    ? [
        ...properties.slice(0, held.index),
        held.row,
        ...properties.slice(held.index),
      ]
    : properties

  const inUse = (name: string) => uses.find(use => same(use.name, name))
  const wanted = (name: string): Chosen =>
    kinds.get(name) ??
    (inUse(name)?.kind?.toLowerCase() as Chosen | undefined) ??
    'text'
  const offers = (name: string): Offer[] =>
    isTagsName(name)
      ? tags.map(({ name, count }) => ({ value: name, about: String(count) }))
      : (inUse(name)?.values.map(value => ({ value })) ?? [])
  const goTo = (name: string) =>
    requestAnimationFrame(() => {
      const rows = [...boxOf(view).querySelectorAll('[data-property]')]
      const row = rows.find(row => row.getAttribute('data-property') === name)
      row?.querySelector<HTMLElement>('[data-stop]')?.focus()
    })

  return (
    <section
      aria-label={t('properties.title')}
      contentEditable={false}
      onContextMenu={event => {
        // A field has the menu of every field. Elsewhere there is none: it
        // would act on the text of the note, behind the editor's back.
        if (!(event.target instanceof HTMLTextAreaElement))
          event.preventDefault()
      }}
    >
      {rows.map((property, index) => {
        const name = property.name.text
        return (
          <div key={name} data-property={name}>
            <Row
              view={view}
              property={property}
              index={index}
              isGone={isGone && property === held.row}
              wanted={wanted(name)}
              offers={offers(name)}
              onKind={kind => setKinds(new Map(kinds).set(name, kind))}
              onNamed={goTo}
              onEditing={isIt =>
                setHeld(last => {
                  if (isIt) return { row: property, index }
                  return last?.row.name.text === name ? null : last
                })
              }
            />
          </div>
        )
      })}
      {isAdding !== false ? (
        <NewRow
          view={view}
          uses={uses.filter(
            use => !properties.some(({ name }) => same(name.text, use.name))
          )}
          onAdded={goTo}
        />
      ) : (
        <div className="note-properties-more">
          <button type="button" onClick={() => startAdding(view)}>
            {t('properties.add')}
          </button>
          <button type="button" onClick={() => editAsText(view)}>
            {t('properties.asText')}
          </button>
        </div>
      )}
    </section>
  )
}
