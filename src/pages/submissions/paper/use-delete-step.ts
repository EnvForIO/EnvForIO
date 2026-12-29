/** Deletes a step that was noted by mistake, and offers to undo that. */
import { useDeleteSubmissionEvent } from '@/api/submissions'
import { useDeleteAndOfferUndo } from '@/hooks/use-undo-toast'

export function useDeleteStep() {
  const remove = useDeleteSubmissionEvent()
  const offerUndo = useDeleteAndOfferUndo()
  const deleteStep = (id: number, name: string) => {
    if (!remove.isPending) offerUndo(name, remove.mutateAsync(id))
  }
  return { deleteStep, isPending: remove.isPending }
}
