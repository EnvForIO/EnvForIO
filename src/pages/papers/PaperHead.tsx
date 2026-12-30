/**
 * The title, the authors and where a paper was published, at the top of its
 * page: fields that read as text for a paper added by hand, plain text for
 * one whose details are Zotero's.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FieldInput } from '@/components/FieldInput'
import { PAGE_TEXT, QUIET_CONTROL } from '@/components/quiet-control'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useDraft } from '@/hooks/use-draft'
import { checkYear } from '@/lib/checks'
import { isEnter } from '@/lib/keys'
import type { PaperUpdate } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import type { ShownPaper } from './shown'
import { inRow } from '@/i18n/words'

export type Save = (change: Partial<PaperUpdate>) => Promise<boolean>

// The title and authors wrap, but each stays one line of text.
const oneLine = (text: string) => text.replace(/\s*\n\s*/g, ' ')

export function TitleField({ title, save }: { title: string; save: Save }) {
  const { t } = useTranslation()
  // A paper needs a title: left empty, the last one comes back.
  const draft = useDraft(title, async text =>
    text.trim() === '' ? true : save({ title: text })
  )
  return (
    <Textarea
      rows={1}
      value={draft.value}
      onChange={e => draft.change(oneLine(e.target.value))}
      onKeyDown={e => isEnter(e) && e.preventDefault()}
      onBlur={draft.commit}
      className={cn(PAGE_TEXT, 'type-item min-h-8 min-w-0 flex-1 py-0')}
      aria-label={t('papers.titleLabel')}
    />
  )
}

export function AuthorsField({
  authors,
  save,
}: {
  authors: string[]
  save: Save
}) {
  const { t } = useTranslation()
  const draft = useDraft(authors.join('; '), text =>
    save({
      authors: text
        .split(';')
        .map(a => a.trim())
        .filter(a => a !== ''),
    })
  )
  return (
    <Textarea
      rows={1}
      value={draft.value}
      onChange={e => draft.change(oneLine(e.target.value))}
      onKeyDown={e => isEnter(e) && e.preventDefault()}
      onBlur={draft.commit}
      placeholder={t('papers.authorsPlaceholder')}
      aria-label={t('papers.authors')}
      className={cn(PAGE_TEXT, '-mt-1.5 min-h-8 py-1 text-muted-foreground')}
    />
  )
}

const PLACE_FIELD = cn(
  QUIET_CONTROL,
  'field-sizing-content w-auto max-w-full text-muted-foreground'
)

/** The venue and the year, on one line. */
export function PlaceFields({
  paper,
  save,
}: {
  paper: ShownPaper
  save: Save
}) {
  const { t } = useTranslation()
  const venue = useDraft(paper.venue, text => save({ venue: text }))
  const year = useDraft(
    paper.year?.toString() ?? '',
    text => save({ year: text.trim() === '' ? null : Number(text) }),
    checkYear
  )
  return (
    <div className="-mx-2 -mt-4 flex flex-wrap items-start">
      <Input
        value={venue.value}
        onChange={e => venue.change(e.target.value)}
        onBlur={venue.commit}
        placeholder={t('papers.venuePlaceholder')}
        aria-label={t('papers.venue')}
        className={PLACE_FIELD}
      />
      <FieldInput
        field={year}
        inputMode="numeric"
        placeholder={t('papers.yearPlaceholder')}
        aria-label={t('papers.year')}
        className={PLACE_FIELD}
        boxClassName="w-auto"
        noteClassName="px-2 pb-1.5"
      />
    </div>
  )
}

const FEW = 10 // authors; a collaboration can have hundreds

/** The authors, below them the venue and the year. */
export function ZoteroByline({ paper }: { paper: ShownPaper }) {
  const { t } = useTranslation()
  const [all, setAll] = useState(false)
  const { authors: names, venue, year } = paper
  const place = inRow(venue, year)
  if (names.length === 0 && place === '') return null
  const hidden = names.length - FEW
  return (
    <div
      {...tip(t('library.fromZotero'))}
      className="-mt-1.5 self-start py-1 text-sm text-muted-foreground"
    >
      <p>
        {(all ? names : names.slice(0, FEW)).join('; ')}
        {!all && hidden > 0 && (
          <>
            {' '}
            <button
              type="button"
              onClick={() => setAll(true)}
              className="text-primary hover:underline"
            >
              {t('library.andMore', { n: hidden })}
            </button>
          </>
        )}
      </p>
      {place !== '' && <p>{place}</p>}
    </div>
  )
}
