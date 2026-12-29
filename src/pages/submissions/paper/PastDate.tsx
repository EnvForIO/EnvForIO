/** A line of the timeline that has been. */
import { useTranslation } from 'react-i18next'
import type { SaveFact } from '@/api/submission-edits'
import { useToday } from '@/api/tasks'
import type { Submission } from '@/lib/tauri-bindings'
import { dayInText } from '../words'
import { dateName } from '../dates'
import { dueText } from '../due'
import { DateRow } from './DateRow'
import { DayFact } from './DueFact'
import { OwnDate } from './OwnDate'
import { eventText } from './event-text'
import { DoneMark, Ring } from './Ring'
import { StepRow } from './StepRow'
import type { PastRow } from './timeline'
import { useDeleteStep } from './use-delete-step'
import { useTick } from './use-tick'

export function PastDate({
  submission: s,
  row,
  lastStep,
  onSave,
}: {
  submission: Submission
  row: PastRow
  lastStep: number // the id of the last step noted
  onSave: SaveFact
}) {
  const { t } = useTranslation()
  const today = useToday()
  const { deleteStep, isPending } = useDeleteStep()
  const own = useTick(s.id)
  if (!today) return null
  const due = (when: string) => t('submissions.paper.dueOn', { when })
  const takeBack = (name: string) => t('submissions.paper.takeBack', { name })

  switch (row.is) {
    case 'submitted': {
      const label = t('submissions.paper.day.submitted')
      return (
        <DateRow mark="done" label={label}>
          <DayFact
            past
            day={row.day}
            label={label}
            placeholder={t('submissions.paper.setDate')}
            onSave={day => day && void onSave({ submittedOn: day })}
          />
        </DateRow>
      )
    }
    case 'news': {
      const { what, decision } = row.event
      const label = decision || t(`submissions.paper.news.${what}`)
      return (
        <StepRow submission={s} event={row.event} mark="done" label={label} />
      )
    }
    case 'sent': {
      const { event } = row
      const label = t(`submissions.paper.sent.${row.what}.${s.kind}`)
      const { planned } = row
      const was =
        row.dueAt !== null
          ? dueText(row.dueAt)
          : planned && planned.day !== event.date
            ? dayInText(planned.day, today)
            : null
      const undo = () => deleteStep(event.id, eventText(event, s.kind, t))
      return (
        <StepRow
          submission={s}
          event={event}
          mark={
            event.id === lastStep ? (
              <Ring
                of={row.what}
                isDone
                label={takeBack(label)}
                isPending={isPending}
                onClick={undo}
              />
            ) : (
              <DoneMark />
            )
          }
          label={label}
          about={was === null ? null : due(was)}
        />
      )
    }
    case 'own': {
      const { date } = row
      const isAsked = date.kind !== 'Other'
      const label = isAsked
        ? t(`submissions.paper.sent.${date.kind}.${s.kind}`)
        : dateName(date, s.kind, t)
      const wasDue =
        date.dueAt !== null
          ? due(dueText(date.dueAt))
          : date.day === date.doneOn
            ? null
            : due(dayInText(date.day, today))
      return (
        <DateRow
          mark={
            <Ring
              of={`date ${date.id}`}
              isDone
              label={takeBack(label)}
              isPending={own.isPending}
              onClick={() => own.untick(date)}
            />
          }
          label={label}
          about={wasDue}
        >
          <OwnDate submission={s} date={date} label={label} />
        </DateRow>
      )
    }
  }
}
