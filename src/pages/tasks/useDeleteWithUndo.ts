/**
 * Deleting a task the way every place does it: close it if it is open in
 * the details pane, delete it (and its subtasks), and offer Undo in a toast.
 */
import { useDeleteTask } from '@/api/tasks'
import { useDeleteAndOfferUndo } from '@/hooks/use-undo-toast'
import type { Task } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'

export function useDeleteWithUndo() {
  const deleteTask = useDeleteTask()
  const offerUndo = useDeleteAndOfferUndo()
  return (task: Task) => {
    const { selectedTaskId, selectTask } = useUIStore.getState()
    if (selectedTaskId === task.id) selectTask(null)
    offerUndo(task.title, deleteTask.mutateAsync(task.id))
  }
}
