/**
 * Calendar: scheduled tasks, the "to plan" list, day notes and per-day
 * available time. Keys live under ['tasks', ...] so task writes refresh them.
 */
import { useQuery } from '@tanstack/react-query'
import { commands, unwrapResult, type Task } from '@/lib/tauri-bindings'
import { topTasks } from '@/pages/tasks/nest'
import { useTaskMutation } from './tasks'

export const calendarKeys = {
  tasks: (from: string, to: string) => ['tasks', 'calendar', from, to] as const,
  unscheduled: ['tasks', 'calendar', 'unscheduled'] as const,
  notes: (from: string, to: string) => ['tasks', 'notes', from, to] as const,
  overrides: (from: string, to: string) =>
    ['tasks', 'overrides', from, to] as const,
}

export function useCalendarTasks(from: string, to: string) {
  return useQuery({
    queryKey: calendarKeys.tasks(from, to),
    queryFn: async () =>
      unwrapResult(await commands.listCalendarTasks(from, to)),
  })
}

function useUnscheduledTasks() {
  return useQuery({
    queryKey: calendarKeys.unscheduled,
    queryFn: async () => unwrapResult(await commands.listUnscheduledTasks()),
  })
}

/**
 * "To plan" in the two groups My Day and the calendar both show it in:
 * planned for a day that passed, and never planned. Which tasks these are,
 * Rust says (`schedule::unscheduled`).
 */
export function useToPlan(): { earlier: Task[]; never: Task[] } {
  const { data: tasks = [] } = useUnscheduledTasks()
  return {
    earlier: topTasks(tasks.filter(task => task.scheduledDate !== null)),
    never: topTasks(tasks.filter(task => task.scheduledDate === null)),
  }
}

export function useDayNotes(from: string, to: string) {
  return useQuery({
    queryKey: calendarKeys.notes(from, to),
    queryFn: async () => unwrapResult(await commands.listDayNotes(from, to)),
  })
}

export function useDayOverrides(from: string, to: string) {
  return useQuery({
    queryKey: calendarKeys.overrides(from, to),
    queryFn: async () =>
      unwrapResult(await commands.listDayOverrides(from, to)),
  })
}

export const useScheduleTask = () =>
  useTaskMutation(async ({ id, date }: { id: number; date: string | null }) =>
    unwrapResult(await commands.scheduleTask(id, date))
  )

/** Puts a task at a time of a day ('HH:MM'); null takes its time away. */
export const usePlaceTask = () =>
  useTaskMutation(
    async (to: { id: number; date: string; start: string | null }) =>
      unwrapResult(await commands.placeTask(to.id, to.date, to.start))
  )

/** Plans several tasks for one day; resolves to the change's id, for undo. */
export const useScheduleTasks = () =>
  useTaskMutation(async ({ ids, date }: { ids: number[]; date: string }) =>
    unwrapResult(await commands.scheduleTasks(ids, date))
  )

export const useSetDayNote = () =>
  useTaskMutation(async ({ date, text }: { date: string; text: string }) =>
    unwrapResult(await commands.setDayNote(date, text))
  )

/** minutes null = back to the weekday's usual time. */
export const useSetDayOverride = () =>
  useTaskMutation(
    async ({ date, minutes }: { date: string; minutes: number | null }) =>
      unwrapResult(await commands.setDayOverride(date, minutes))
  )
