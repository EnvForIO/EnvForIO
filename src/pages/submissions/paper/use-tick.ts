/** Ticks off a date of the user's own: it was done today. Or it was not. */
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { useSaveSubmissionDate } from '@/api/submissions'
import { useToday } from '@/api/tasks'
import type { SubmissionDate } from '@/lib/tauri-bindings'

export function useTick(submissionId: number) {
  const today = useToday()
  const { mutate, isPending } = useSaveSubmissionDate()
  const set = (
    { id, kind, name, day, dueAt }: SubmissionDate,
    doneOn: string | null
  ) =>
    mutate(
      { submissionId, id, date: { kind, name, day, dueAt, doneOn } },
      { onError: error => toast.error(errorText(error)) }
    )
  return {
    tick: (date: SubmissionDate) => set(date, today ?? null),
    untick: (date: SubmissionDate) => set(date, null),
    isPending,
  }
}
