/**
 * One line of facts under a submission's title: venue, publisher, number,
 * the user's place among the authors, the idea, the site, and the venue
 * before or after it. A click changes a fact; what is not set is in
 * "+ Detail".
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ExternalLinkIcon, PlusIcon } from 'lucide-react'
import { PAGE_TEXT } from '@/components/quiet-control'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import type { AuthorPlace, Submission } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { FACT } from '@/pages/ideas/fact'
import { useUIStore } from '@/store/ui-store'
import { openSite } from '../list/open-site'
import { roleText } from '../words'
import type { SaveFact } from '@/api/submission-edits'
import { IdeaFact } from './IdeaFact'
import { SavedText } from './SavedText'
import { WhereFields, type WhereField } from './WhereFields'

const DETAILS = ['publisher', 'number', 'site', 'idea', 'note'] as const
type Detail = (typeof DETAILS)[number]
const PLACES: AuthorPlace[] = ['First', 'Second', 'Middle', 'Last']

export function Facts({
  submission: s,
  onSave,
}: {
  submission: Submission
  onSave: SaveFact
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState<WhereField | 'idea' | 'note' | null>(null)
  const isSet: Record<Detail, boolean> = {
    publisher: s.publisher !== '',
    number: s.number !== '',
    site: s.site !== '',
    idea: s.idea !== null,
    note: s.note !== '',
  }
  const missing = DETAILS.filter(d => !isSet[d] && d !== open)

  /** The fields of where it was sent, at the one that was clicked. */
  const where = (field: WhereField, text: string) => (
    <Popover
      open={open === field}
      onOpenChange={to => setOpen(to ? field : null)}
    >
      <PopoverTrigger
        aria-label={t('submissions.paper.changeFact', { fact: text })}
        className={FACT}
      >
        <span className="truncate">{text}</span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-100 p-3">
        <WhereFields
          submission={s}
          first={field}
          onSave={onSave}
          onClose={() => setOpen(null)}
        />
      </PopoverContent>
    </Popover>
  )

  return (
    <>
      <div className="-mx-2 flex flex-wrap items-center gap-x-1">
        {where('venue', s.venue)}
        {(isSet.publisher || open === 'publisher') &&
          where('publisher', s.publisher || t('submissions.paper.publisher'))}
        {(isSet.number || open === 'number') &&
          where(
            'number',
            isSet.number
              ? t('submissions.paper.numberIs', { number: s.number })
              : t('submissions.paper.number')
          )}
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger className={FACT}>
            {roleText(s, t)}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuRadioGroup
              value={s.author}
              onValueChange={to => void onSave({ author: to as AuthorPlace })}
            >
              {PLACES.map(place => (
                <DropdownMenuRadioItem key={place} value={place}>
                  {t(`submissions.paper.author.${place}`)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem
              checked={s.isCorresponding}
              onCheckedChange={to => void onSave({ corresponding: to })}
            >
              {t('submissions.paper.corresponding')}
            </DropdownMenuCheckboxItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {(isSet.idea || open === 'idea') && (
          <IdeaFact
            idea={s.idea}
            isOpen={open === 'idea'}
            onOpen={to => setOpen(to ? 'idea' : null)}
            onSave={onSave}
          />
        )}
        {s.previous && <Other other={s.previous} isNext={false} />}
        {s.next && <Other other={s.next} isNext />}
        {isSet.site && (
          <button
            type="button"
            {...tip(s.site)}
            onClick={() =>
              openSite(
                s.site,
                s.outcome === null ? [{ id: s.id, place: 'page' }] : []
              )
            }
            className={cn(FACT, 'gap-1.5 text-primary hover:text-primary')}
          >
            {t('submissions.paper.openSite')}
            <ExternalLinkIcon className="size-3.5" />
          </button>
        )}
        {!isSet.site &&
          open === 'site' &&
          where('site', t('submissions.paper.site'))}
        {missing.length > 0 && (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger className={cn(FACT, 'gap-1')}>
              <PlusIcon className="size-3.5" />
              {t('ideas.addDetail')}
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              // The focus goes on to what was asked for.
              onCloseAutoFocus={e => open && e.preventDefault()}
            >
              {missing.map(detail => (
                <DropdownMenuItem key={detail} onSelect={() => setOpen(detail)}>
                  {t(`submissions.paper.${detail}`)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {(isSet.note || open === 'note') && (
        <SavedText
          autoFocus={open === 'note'}
          saved={s.note}
          onSave={note => onSave({ note })}
          onLeave={() => setOpen(now => (now === 'note' ? null : now))}
          placeholder={t('submissions.paper.notePlaceholder')}
          aria-label={t('submissions.paper.note')}
          className={cn(PAGE_TEXT, 'min-h-8 max-w-168 py-1')}
        />
      )}
    </>
  )
}

/** "Rejected by NeurIPS 2026": opens that one. */
function Other({
  other,
  isNext,
}: {
  other: NonNullable<Submission['previous']>
  isNext: boolean
}) {
  const { t } = useTranslation()
  const openSubmission = useUIStore(state => state.openSubmission)
  const how = isNext ? 'sentOn' : (other.outcome ?? 'before')
  return (
    <button
      type="button"
      onClick={() => openSubmission(other.id)}
      className={cn(FACT, 'text-primary hover:text-primary')}
    >
      <span className="truncate">
        {t(`submissions.paper.other.${how}`, { venue: other.venue })}
      </span>
    </button>
  )
}
