/** A line of the timeline that is to come. */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { SaveFact } from '@/api/submission-edits'
import { useToday } from '@/api/tasks'
import type { Submission, SubmissionDate } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { daysTo } from '@/pages/tasks/dates'
import { dateName, kindName, openDates } from '../dates'
import { URGENCY_TEXT } from '../words'
import { DateForm, type TypedDate } from './DateForm'
import { DateRow } from './DateRow'
import { DATE_FACT } from './decided'
import { DayFact, DueFact } from './DueFact'
import { ExpectedDecision } from './ExpectedDecision'
import { OwnDate } from './OwnDate'
import { FormPopover } from './FormPopover'
import { Ring } from './Ring'
import type { Asked, OpenRow } from './timeline'
import { useSent } from './use-sent'
import { useTick } from './use-tick'

const SOON = 7 // days, as everywhere

/** Late once it has passed, by the hour if there is one; soon from a week
 *  before the day to finish on. */
function toneOf(
  { day, dueAt, finishOn }: Pick<SubmissionDate, 'day' | 'dueAt' | 'finishOn'>,
  today: string
): string | undefined {
  if (dueAt === null ? day < today : dueAt < Date.now())
    return URGENCY_TEXT.late
  return daysTo(finishOn, today) <= SOON ? URGENCY_TEXT.soon : undefined
}

export function OpenDate({
  submission: s,
  row,
  onSave,
}: {
  submission: Submission
  row: OpenRow
  onSave: SaveFact
}) {
  const { t } = useTranslation()
  const today = useToday()
  const sent = useSent(s)
  const { tick, isPending } = useTick(s.id)
  if (!today) return null
  /** As its button in the bar. */
  const sentRing = (what: Asked) => (
    <Ring
      of={what}
      label={t(`submissions.paper.mark.${what}.${s.kind}`)}
      isPending={sent.isPending}
      onClick={() => sent.now(what)}
    />
  )
  // A paper that left the venue has nothing late.
  const toneOfOwn = (date: SubmissionDate) =>
    openDates(s).includes(date) ? toneOf(date, today) : undefined

  switch (row.is) {
    case 'reviews': {
      const label = t('submissions.paper.day.reviews')
      return (
        <DateRow mark="open" label={label}>
          <DayFact
            day={row.day}
            label={label}
            placeholder={t('submissions.paper.setDate')}
            onSave={reviewsOn => void onSave({ reviewsOn })}
          />
        </DateRow>
      )
    }
    case 'decision':
      return (
        <DateRow mark="open" label={t('submissions.paper.day.decision')}>
          <ExpectedDecision
            // One of an earlier round says nothing of this one.
            submission={
              row.day === null
                ? { ...s, decisionFrom: null, decisionTo: null }
                : s
            }
            today={today}
            onSave={onSave}
          />
        </DateRow>
      )
    case 'needed': {
      const label = kindName(row.what, s.kind, t)
      const { day } = row
      // What a coauthor does is only the user's concern once it is late.
      const own =
        s.dueAt !== null && day !== null
          ? toneOf({ day, dueAt: s.dueAt, finishOn: s.finishOn ?? day }, today)
          : undefined
      const tone = s.withCoauthor && own !== URGENCY_TEXT.late ? undefined : own
      return (
        <DateRow mark={sentRing(row.what)} label={label} tone={tone}>
          <DueFact
            dueAt={s.dueAt}
            label={label}
            className={tone}
            onSave={dueAt => void onSave({ dueAt })}
          />
        </DateRow>
      )
    }
    case 'asked': {
      const label = kindName(row.what, s.kind, t)
      const { date } = row
      // Nobody has asked for it: there is nothing to tick yet.
      if (date === null)
        return (
          <DateRow mark="open" label={label}>
            <NewDate submission={s} what={row.what} label={label} />
          </DateRow>
        )
      const tone = toneOfOwn(date)
      return (
        <DateRow
          mark={
            // Final files are only sent once the paper is accepted.
            row.what === 'SendFinal' && s.outcome !== 'Accepted'
              ? 'open'
              : sentRing(row.what)
          }
          label={label}
          tone={tone}
        >
          <OwnDate submission={s} date={date} label={label} className={tone} />
        </DateRow>
      )
    }
    case 'own': {
      const { date } = row
      const label = dateName(date, s.kind, t)
      const tone = toneOfOwn(date)
      return (
        <DateRow
          mark={
            <Ring
              of={`date ${date.id}`}
              label={t('submissions.paper.date.tick', { name: label })}
              isPending={isPending}
              onClick={() => tick(date)}
            />
          }
          label={label}
          tone={tone}
        >
          <OwnDate submission={s} date={date} label={label} className={tone} />
        </DateRow>
      )
    }
  }
}

/** "Set date" of something a venue asks for, before it does. */
function NewDate({
  submission,
  what,
  label,
}: {
  submission: Submission
  what: Extract<OpenRow, { is: 'asked' }>['what']
  label: string
}) {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(false)
  return (
    <FormPopover<TypedDate>
      isOpen={isOpen}
      onOpen={setIsOpen}
      trigger={
        <button
          type="button"
          aria-label={t('submissions.paper.setDateOf', { name: label })}
          className={cn(DATE_FACT, 'text-primary')}
        >
          {t('submissions.paper.setDate')}
        </button>
      }
    >
      {form => (
        <DateForm {...form} submission={submission} date={null} kind={what} />
      )}
    </FormPopover>
  )
}
