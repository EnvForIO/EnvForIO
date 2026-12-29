/** A step on the timeline: its name and its day both open the form that
 *  corrects it. */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToday } from '@/api/tasks'
import type { Submission, SubmissionEvent } from '@/lib/tauri-bindings'
import { shortDate } from '@/pages/tasks/dates'
import { DateRow } from './DateRow'
import { DATE_FACT } from './decided'
import { eventText } from './event-text'
import { StepFact } from './StepFact'

export function StepRow({
  submission: s,
  event,
  label,
  ...row
}: {
  submission: Submission
  event: SubmissionEvent
  mark: React.ReactNode
  label: string
  about?: string | null
}) {
  const { t } = useTranslation()
  const today = useToday()
  const [isOpen, setIsOpen] = useState(false)
  return (
    <DateRow
      {...row}
      label={
        // For the pointer: the keyboard has the day.
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setIsOpen(true)}
          className="-mx-1 rounded-sm px-1 text-start hover:bg-accent"
        >
          {label}
        </button>
      }
    >
      <StepFact
        event={event}
        name={eventText(event, s.kind, t)}
        venue={s.kind}
        isOpen={isOpen}
        onOpen={setIsOpen}
        heading="submission-dates"
      >
        <button
          type="button"
          aria-label={t('submissions.paper.changeStep', { step: label })}
          className={DATE_FACT}
        >
          {shortDate(event.date, today)}
        </button>
      </StepFact>
    </DateRow>
  )
}
