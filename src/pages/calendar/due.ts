/** How near a task is on its due day: red is only for late ones. */
import { formatDate, parseDate } from '@/pages/tasks/dates'

export type DueMark = 'late' | 'soon' | 'later'

const SOON_DAYS = 2

export function dueMark(
  task: { dueDate: string | null; doneAt: string | null },
  today: string
): DueMark {
  if (task.dueDate === null || task.doneAt !== null) return 'later'
  if (task.dueDate < today) return 'late'
  const soon = parseDate(today)
  soon.setDate(soon.getDate() + SOON_DAYS)
  return task.dueDate <= formatDate(soon) ? 'soon' : 'later'
}
