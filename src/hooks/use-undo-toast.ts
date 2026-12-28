/**
 * After something is deleted: says so, with an Undo button that brings back
 * that very thing, whatever was changed or deleted after it. Ctrl+Z undoes
 * the last change.
 */
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { useUndo } from '@/api/tasks'
import { errorText } from '@/api/papers'
import { commands } from '@/lib/tauri-bindings'

/** Undoes a change (default: the last one) and says what that was. */
export function useUndoAndTell() {
  const { t } = useTranslation()
  const undo = useUndo()
  // Promises, not mutate's callbacks: those are dropped when the component
  // is gone by then, as the deleted thing's own page usually is.
  return (change: number | null = null) =>
    void undo.mutateAsync(change).then(
      what => toast(what ? t('undo.done', { what }) : t('undo.nothing')),
      error =>
        toast.error(t('undo.failed', { why: errorText(error) }), {
          description: change === null ? t('undo.skipped') : undefined,
        })
    )
}

/** Runs `remove`, which resolves to the change's id, then offers to undo it. */
export function useDeleteAndOfferUndo() {
  const { t } = useTranslation()
  const undo = useUndoAndTell()
  return (title: string, remove: Promise<unknown>) =>
    void remove.then(
      async result => {
        // TODO: IdeaDetail and PaperDetail end in `.then(onDeleted)`, which
        // drops the id. The last change is theirs as long as nothing else is
        // deleted in the same moment; let them pass the id on instead.
        const change =
          typeof result === 'number' ? result : await commands.peekUndo()
        toast(t('undo.deleted', { title }), {
          action: { label: t('undo.undo'), onClick: () => undo(change) },
        })
      },
      error => toast.error(errorText(error))
    )
}
