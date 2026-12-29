/** The date of a line that the user added: a click edits all of it, or takes
 *  it away. */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useDeleteSubmissionDate } from '@/api/submissions'
import { useToday } from '@/api/tasks'
import { useDeleteAndOfferUndo } from '@/hooks/use-undo-toast'
import { fullDay, fullMoment, parseDate } from '@/lib/day-label'
import type { Submission, SubmissionDate } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { shortDate } from '@/pages/tasks/dates'
import { aoeText, dueText } from '../due'
import { DateForm, type TypedDate } from './DateForm'
import { DATE_FACT } from './decided'
import { FormPopover } from './FormPopover'
import { useLeaveRow } from './use-leave-row'

export function OwnDate({
  submission,
  date,
  label,
  className,
}: {
  submission: Submission
  date: SubmissionDate
  label: string
  className?: string
}) {
  const { t } = useTranslation()
  const today = useToday()
  const remove = useDeleteSubmissionDate()
  const offerUndo = useDeleteAndOfferUndo()
  const { leaveRow, onCloseAutoFocus } = useLeaveRow('submission-dates')
  const [isOpen, setIsOpen] = useState(false)
  const { doneOn, dueAt, day } = date
  const text =
    doneOn !== null
      ? shortDate(doneOn, today)
      : dueAt !== null
        ? dueText(dueAt)
        : shortDate(day, today)
  const whole =
    doneOn === null && dueAt !== null
      ? t('submissions.paper.dueTip', {
          own: fullMoment(dueAt),
          aoe: aoeText(dueAt),
        })
      : fullDay(parseDate(doneOn ?? day))

  return (
    <FormPopover<TypedDate>
      isOpen={isOpen}
      onOpen={setIsOpen}
      onCloseAutoFocus={onCloseAutoFocus}
      trigger={
        <button
          type="button"
          aria-label={t('submissions.paper.changeStep', { step: label })}
          {...tip(whole)}
          className={cn(DATE_FACT, className)}
        >
          {text}
        </button>
      }
    >
      {form => (
        <DateForm
          {...form}
          submission={submission}
          date={date}
          onDelete={() => {
            leaveRow()
            form.close()
            offerUndo(label, remove.mutateAsync(date.id))
          }}
        />
      )}
    </FormPopover>
  )
}
