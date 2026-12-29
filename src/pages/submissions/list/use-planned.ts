/** What a plan for the next venue changes of the paper that was turned down:
 *  there is no choice to make any more. */
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { useSaveFact } from '@/api/submission-edits'
import { useNoteSubmission } from '@/api/submissions'
import type { Submission } from '@/lib/tauri-bindings'

export function usePlanned(s: Submission) {
  const note = useNoteSubmission()
  const save = useSaveFact(s.id)
  /** Once the idea has its project. The idea comes first: the history says
   *  which venue by the idea's project. */
  return async (ideaId: number) => {
    if (s.idea?.id !== ideaId) await save({ idea: ideaId })
    if (s.needs !== 'ChooseNext') return
    const step = { type: 'LetRest' } as const
    await note
      .mutateAsync({ id: s.id, noted: { step, since: null, lookOn: null } })
      .catch((error: unknown) => toast.error(errorText(error)))
  }
}
