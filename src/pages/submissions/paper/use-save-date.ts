/**
 * Keeps a date of the user's own. One of what a venue asks for that is done
 * is a step: it notes the sending on that day, which hands the turn back. Only
 * from before the last step it is a past round, written down as a done date.
 * A date that is saved and sent at once is one change, with one Undo.
 */
import { useSaveSubmissionDate, useSubmissionEvents } from '@/api/submissions'
import type {
  Submission,
  SubmissionDate,
  SubmissionDateInput,
} from '@/lib/tauri-bindings'
import { lastStepDay } from './timeline'
import { useSent } from './use-sent'

export function useSaveDate(
  s: Submission,
  date: SubmissionDate | null // null: a new one
) {
  const { data: events = [] } = useSubmissionEvents(s.id)
  const write = useSaveSubmissionDate()
  const sent = useSent(s)

  /** Resolves to null once it is kept, else to why not. `isDue`: its day is
   *  until when, not when it was sent. */
  const save = async (
    to: SubmissionDateInput,
    isDue: boolean
  ): Promise<string | null> => {
    const { kind, day, dueAt, doneOn } = to
    const isNow = date
      ? date.doneOn === null
      : doneOn !== null &&
        doneOn >= lastStepDay(events) &&
        (s.outcome === null || kind === 'SendFinal')
    if (kind === 'Other' || doneOn === null || !isNow) {
      const id = date?.id ?? null
      await write.mutateAsync({ submissionId: s.id, id, date: to })
      return null
    }
    const isKnown = date
      ? date.kind === kind && date.day === day && date.dueAt === dueAt
      : kind === 'SendFinal' ||
        s.needs === kind ||
        s.dates.some(d => d.kind === kind && d.doneOn === null)
    // Until when it was due is told by the date, which the step then ends.
    const isNews = date || (isDue && (dueAt !== null || day !== doneOn))
    return sent.on(
      kind,
      doneOn,
      !isKnown && isNews
        ? { dateId: date?.id ?? null, date: { ...to, doneOn: null } }
        : undefined
    )
  }
  return { save, isPending: write.isPending || sent.isPending }
}
