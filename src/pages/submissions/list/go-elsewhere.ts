/**
 * A paper that was turned down goes on to another venue: the one way there,
 * from the list and from its page. The dialog asks whether it was sent already
 * or is only planned, and with a plan "Choose where next" is over. The venue it
 * was planned for is filled in.
 */
import type { Submission } from '@/lib/tauri-bindings'
import { useSubmissionDialog } from '../dialog-store'

export const goElsewhere = (s: Submission): void =>
  useSubmissionDialog.getState().open({
    previousId: s.id,
    title: s.title,
    venue: s.plannedFor ?? '',
    ideaId: s.idea?.id ?? null,
    author: s.author,
    isCorresponding: s.isCorresponding,
  })
