/**
 * Deleting a task the way every place does it: delete it (and its subtasks),
 * go on to the next row, in the details too when it was open there, and
 * offer Undo in a toast.
 */
import { useDeleteTask } from '@/api/tasks'
import { useDeleteAndOfferUndo } from '@/hooks/use-undo-toast'
import type { Task } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import { rowAfter } from './row-focus'

export function useDeleteWithUndo() {
  const deleteTask = useDeleteTask()
  const offerUndo = useDeleteAndOfferUndo()
  return (task: Task) => {
    const { selectedTaskId, selectTask } = useUIStore.getState()
    const next = rowAfter(task.id)
    if (selectedTaskId === task.id)
      selectTask(next ? Number(next.dataset.taskRow) : null)
    next?.focus()
    offerUndo(task.title, deleteTask.mutateAsync(task.id))
  }
}
