/**
 * Keeps a date of the user's own. One of what a venue asks for that is done
 * is a step: it notes the sending on that day, which hands the turn back. Only
 * from before the last step it is a past round, written down as a done date.
 */
import { useRef } from 'react'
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
  // A new one that is kept, though its sending was refused after that.
  const added = useRef<number | null>(null)

  const put = async (to: SubmissionDateInput) => {
    const id = date?.id ?? added.current
    const kept = await write.mutateAsync({ submissionId: s.id, id, date: to })
    if (id === null) added.current = kept.id
  }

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
      await put(to)
      return null
    }
    const isKnown = date
      ? date.kind === kind && date.day === day && date.dueAt === dueAt
      : kind === 'SendFinal' ||
        s.needs === kind ||
        s.dates.some(
          d => d.kind === kind && d.doneOn === null && d.id !== added.current
        )
    // Until when it was due is told by the date, which the step then ends.
    if (!isKnown && (date || (isDue && (dueAt !== null || day !== doneOn))))
      await put({ ...to, doneOn: null })
    return sent.on(kind, doneOn)
  }
  return { save, isPending: write.isPending || sent.isPending }
}
