/**
 * Ticking a task the way every place does it: finish it (with its open
 * subtasks) and say so for a moment, with Undo. Ticking several one after
 * the other keeps one message, about the last of them; Ctrl+Z goes back
 * through all.
 */
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { useSetTaskDone } from '@/api/tasks'
import { useUndoAndTell } from '@/hooks/use-undo-toast'
import { notice } from '@/lib/notice'
import type { Task } from '@/lib/tauri-bindings'

const ID = 'task-done'

export function useSetDone() {
  const { t } = useTranslation()
  const setDone = useSetTaskDone()
  const undo = useUndoAndTell()
  // Promises, not mutate's callbacks: the row is often gone by then.
  // Resolves once the lists show it.
  return (task: Pick<Task, 'id' | 'title'>, done: boolean): Promise<unknown> =>
    setDone.mutateAsync({ id: task.id, done }).then(
      change => {
        if (!done || change === null) return void toast.dismiss(ID)
        notice(t('undo.finished', { title: task.title }), {
          id: ID,
          action: { label: t('undo.undo'), onClick: () => undo(change) },
        })
      },
      error => toast.error(errorText(error))
    )
}
