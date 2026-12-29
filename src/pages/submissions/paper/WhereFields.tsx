/**
 * Where a paper was sent: venue and its kind, publisher, number and the
 * address of its page there. Each saves when it is left.
 */
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FieldNote } from '@/components/FieldNote'
import { PropertyRow } from '@/components/PropertyRow'
import { QUIET_CONTROL } from '@/components/quiet-control'
import { Input } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { useDraft } from '@/hooks/use-draft'
import { isEnter } from '@/lib/keys'
import type { Submission, VenueKind } from '@/lib/tauri-bindings'
import type { SaveFact } from '@/api/submission-edits'
import { webAddress } from '../list/open-site'
import { PUBLISHERS } from '../list/publishers'

/** '' for none, null when it is no address. */
const readSite = (text: string) => (text.trim() === '' ? '' : webAddress(text))

export type WhereField = 'venue' | 'publisher' | 'number' | 'site'

export function WhereFields({
  submission: s,
  first,
  onSave,
  onClose,
}: {
  submission: Submission
  first: WhereField // has the cursor
  onSave: SaveFact
  onClose: () => void
}) {
  const { t } = useTranslation()
  const listId = useId()
  const noteId = useId()
  const [isBadSite, setIsBadSite] = useState(false)
  // Left empty, the last name comes back: a submission needs a venue.
  const venue = useDraft(s.venue, async text =>
    text.trim() === '' ? true : onSave({ venue: text.trim() })
  )
  const publisher = useDraft(s.publisher, text =>
    onSave({ publisher: text.trim() })
  )
  const number = useDraft(s.number, text => onSave({ number: text.trim() }))
  const site = useDraft(s.site, async text => {
    const address = readSite(text)
    setIsBadSite(address === null)
    return address === null ? false : onSave({ site: address })
  })
  const drafts = { venue, publisher, number, site }

  const field = (name: WhereField, props?: React.ComponentProps<'input'>) => {
    const draft = drafts[name]
    return (
      <Input
        autoFocus={name === first}
        value={draft.value}
        onChange={e => {
          if (name === 'site') setIsBadSite(false)
          draft.change(e.target.value)
        }}
        onBlur={draft.commit}
        onKeyDown={e => {
          if (!isEnter(e)) return
          draft.commit()
          // An address that cannot be read stays, to be corrected.
          if (name !== 'site' || readSite(draft.value) !== null) onClose()
        }}
        aria-label={t(`submissions.paper.${name}`)}
        className={QUIET_CONTROL}
        {...props}
      />
    )
  }

  return (
    <>
      <PropertyRow label={t('submissions.paper.venue')}>
        {field('venue')}
      </PropertyRow>
      <PropertyRow label={t('submissions.paper.kind')}>
        <Segmented<VenueKind>
          value={s.kind}
          label={t('submissions.paper.kind')}
          options={[
            {
              value: 'Conference',
              label: t('submissions.paper.kind.Conference'),
            },
            { value: 'Journal', label: t('submissions.paper.kind.Journal') },
          ]}
          onChange={kind => void onSave({ kind })}
          className="ms-2"
        />
      </PropertyRow>
      <PropertyRow label={t('submissions.paper.publisher')}>
        {field('publisher', {
          list: listId,
          placeholder: t('submissions.paper.none'),
        })}
        <datalist id={listId}>
          {PUBLISHERS.map(name => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </PropertyRow>
      <PropertyRow label={t('submissions.paper.number')}>
        {field('number', { placeholder: t('submissions.paper.numberHint') })}
      </PropertyRow>
      <PropertyRow label={t('submissions.paper.site')}>
        {field('site', {
          placeholder: t('submissions.paper.siteHint'),
          'aria-invalid': isBadSite || undefined,
          'aria-describedby': noteId,
        })}
        <FieldNote id={noteId} className="px-2 empty:hidden">
          {isBadSite && t('submissions.paper.badSite')}
        </FieldNote>
      </PropertyRow>
    </>
  )
}
