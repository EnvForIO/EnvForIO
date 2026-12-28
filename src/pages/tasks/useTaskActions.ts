/**
 * What can be done to a task from a list, by mouse, key or right-click menu:
 * tick, star, pin, plan for a day, delete.
 */
import { useSaveTask, useToday } from '@/api/tasks'
import type { Task } from '@/lib/tauri-bindings'
import { nextWeekOf, tomorrowOf } from './dates'
import { useDeleteWithUndo } from './useDeleteWithUndo'
import { useSetDone } from './useSetDone'

export function useTaskActions(task: Task) {
  const today = useToday()
  const save = useSaveTask(task.id)
  const setDone = useSetDone()
  const deleteWithUndo = useDeleteWithUndo()

  const done = task.doneAt !== null
  // In My Day = planned for today.
  const inMyDay = today !== undefined && task.scheduledDate === today
  const planFor = (date: string | null) => void save({ scheduledDate: date })

  return {
    today,
    done,
    inMyDay,
    // A promise for who shows the tick before it is saved (`TaskRow`).
    toggleDone: (): unknown => setDone(task, !done),
    toggleStar: () => void save({ isImportant: !task.isImportant }),
    togglePin: () => void save({ isPinned: !task.isPinned }),
    toggleMyDay: () => today && planFor(inMyDay ? null : today),
    planToday: () => today && planFor(today),
    planTomorrow: () => today && planFor(tomorrowOf(today)),
    planNextWeek: () => today && planFor(nextWeekOf(today)),
    remove: () => deleteWithUndo(task),
  }
}
