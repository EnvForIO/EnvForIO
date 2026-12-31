/**
 * ISO date helpers and task drag/resize date math for the Gantt timeline.
 *
 * Notable rules:
 * - shifting a task moves `scheduledDate` and `dueDate` by the same delta while
 *   preserving nulls
 * - resizing clamps so start never passes end; single-date tasks stretch into a
 *   two-date span, and inverted (`dueDate < scheduledDate`) tasks preserve their
 *   original field mapping
 */
import { addDays, formatDate, parseDate } from '@/lib/day-label'
import type { Task } from '@/lib/tauri-bindings'

// ---------------------------------------------------------------------------
// ISO date helpers

export function addDaysIso(date: string, days: number): string {
  return formatDate(addDays(parseDate(date), days))
}

export function minDate(dates: (string | null | undefined)[]): string | null {
  let best: string | null = null
  for (const d of dates) {
    if (d && (best === null || d < best)) best = d
  }
  return best
}

export function maxDate(dates: (string | null | undefined)[]): string | null {
  let best: string | null = null
  for (const d of dates) {
    if (d && (best === null || d > best)) best = d
  }
  return best
}

// ---------------------------------------------------------------------------
// Task drag and resize math

/** Shifts a task's scheduled and due dates by the same delta. */
export function computeTaskShift(
  task: Pick<Task, 'scheduledDate' | 'dueDate'>,
  deltaDays: number
): { scheduledDate: string | null; dueDate: string | null } {
  if (deltaDays === 0) {
    return { scheduledDate: task.scheduledDate, dueDate: task.dueDate }
  }
  return {
    scheduledDate:
      task.scheduledDate !== null
        ? addDaysIso(task.scheduledDate, deltaDays)
        : null,
    dueDate: task.dueDate !== null ? addDaysIso(task.dueDate, deltaDays) : null,
  }
}

/**
 * Resizes a task bar from its start or end edge, clamping so start never
 * passes end. Single-date tasks become a two-date span when stretched.
 */
export function computeTaskResize(
  task: Pick<Task, 'scheduledDate' | 'dueDate'>,
  edge: 'start' | 'end',
  newDate: string
): { scheduledDate: string | null; dueDate: string | null } {
  const { scheduledDate, dueDate } = task
  const singleDate = scheduledDate ?? dueDate
  if (singleDate === null) {
    return { scheduledDate: null, dueDate: null }
  }

  // Keep field assignment intact when a user entered dueDate before scheduledDate.
  const inverted =
    scheduledDate !== null && dueDate !== null && dueDate < scheduledDate
  const curStart = inverted ? dueDate : singleDate
  const curEnd = inverted ? scheduledDate : (dueDate ?? singleDate)

  const nextStart =
    edge === 'start' ? (newDate <= curEnd ? newDate : curEnd) : curStart
  const nextEnd =
    edge === 'end' ? (newDate >= curStart ? newDate : curStart) : curEnd

  return inverted
    ? { scheduledDate: nextEnd, dueDate: nextStart }
    : { scheduledDate: nextStart, dueDate: nextEnd }
}
