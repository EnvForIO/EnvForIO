/** The marks of submissions by day, for the Calendar, none while hidden; and
 *  the hour of a deadline for the task that stands for it. */
import { useTranslation } from 'react-i18next'
import { useSubmissions } from '@/api/submissions'
import { useNow } from '@/hooks/useNow'
import type { Task } from '@/lib/tauri-bindings'
import { useKept } from './kept'
import { deadlineText, hourOn, marksOn, type DayMark } from './marks'

export function useMarks(
  today: string,
  from: string,
  tasksOn: (date: string) => Task[]
): (date: string) => DayMark[] {
  const { t } = useTranslation()
  const now = useNow()
  const { data: all = [] } = useSubmissions()
  const isShown = useKept(state => state.isOnCalendar)
  return date =>
    isShown ? marksOn(all, date, { tasksOn, from, today, now, t }) : []
}

/** "Rebuttal due Tue 04:00", when this is the task of a submission. */
export function useDeadlineOf(taskId: number): string | null {
  const { t } = useTranslation()
  const { data: all = [] } = useSubmissions()
  return deadlineText(all, taskId, t)
}

/** The hour of the deadline that a task of this day stands for, if any. */
export function useHours(date: string): (task: Task) => string | null {
  const { data: all = [] } = useSubmissions()
  return task => (task.doneAt === null ? hourOn(all, task.id, date) : null)
}
