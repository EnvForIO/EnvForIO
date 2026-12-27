/**
 * After something is deleted: says so, with an Undo button. The same undo
 * as Ctrl+Z.
 */
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { useUndo } from '@/api/tasks'
import { errorText } from '@/api/papers'

/** Undoes the last change and says what that was. */
export function useUndoAndTell() {
  const { t } = useTranslation()
  const undo = useUndo()
  // Promises, not mutate's callbacks: those are dropped when the component
  // is gone by then, as the deleted thing's own page usually is.
  return () =>
    void undo.mutateAsync(undefined).then(
      what => toast(what ? t('undo.done', { what }) : t('undo.nothing')),
      error => toast.error(t('undo.failed', { why: errorText(error) }))
    )
}

/** Runs `remove`, then offers to undo it. */
export function useDeleteAndOfferUndo() {
  const { t } = useTranslation()
  const undo = useUndoAndTell()
  return (title: string, remove: Promise<unknown>) =>
    void remove.then(
      () =>
        toast(t('undo.deleted', { title }), {
          action: { label: t('undo.undo'), onClick: undo },
        }),
      error => toast.error(errorText(error))
    )
}
