/**
 * What the hours of a day hold and where: events and tasks with a time as
 * blocks, in minutes from midnight, those at the same time side by side.
 */
import type { CalendarEvent, Task } from '@/lib/tauri-bindings'
import { dayEnd, dayStart } from '../events'

export const DAY = 24 * 60 // minutes
export const STEP = 15 // minutes a dragged task moves by
const SHORTEST = 25 // minutes a block needs to carry its name
const NAME = 45 // minutes its name and time take

export interface Span {
  start: number // minutes from midnight
  end: number
}

export interface Block extends Span {
  event?: CalendarEvent
  task?: Task
}

/** Its place among the blocks that overlap it. */
export type Placed<T> = T & {
  column: number
  columns: number
  /** Those beside it start later, below its name: it may go under them. */
  isWide: boolean
}

/** A day's blocks as drawn. */
export interface DayLayout<T> {
  shown: Placed<T>[]
  /** More at once than there is room for: one block for these. */
  rest: (Span & { blocks: T[] })[]
}

/** Columns of a day; with more at once, the last one says how many more. */
export const MOST = 3

const minutesOf = (time: string): number => {
  const [hours = 0, minutes = 0] = time.split(':').map(Number)
  return hours * 60 + minutes
}

export const timeOf = (minutes: number): string =>
  [Math.floor(minutes / 60), minutes % 60]
    .map(part => String(part).padStart(2, '0'))
    .join(':')

/** How long a task's block is: its slot, else its estimate, else half an hour. */
export function taskMinutes(task: Task): number {
  const slot =
    task.startTime && task.endTime
      ? minutesOf(task.endTime) - minutesOf(task.startTime)
      : 0
  return slot > 0 ? slot : (task.estimateMinutes ?? 30)
}

export function taskSpan(task: Task): Span {
  const start = minutesOf(task.startTime ?? '00:00')
  return { start, end: Math.min(DAY, start + taskMinutes(task)) }
}

/** The part of an event on a day. */
export function eventSpan(event: CalendarEvent, date: string): Span {
  const from = Math.max(event.startMs, dayStart(date))
  const to = Math.min(event.endMs, dayEnd(date))
  // By the clock, not the time gone by: some days have 23 or 25 hours.
  const wall = (ms: number) => {
    const at = new Date(ms)
    return at.getHours() * 60 + at.getMinutes()
  }
  const start = wall(from)
  return { start, end: to === dayEnd(date) ? DAY : Math.max(start, wall(to)) }
}

/** Does it stand at the top of its day, not among the hours? */
export const isWholeDay = (event: CalendarEvent): boolean =>
  event.allDay || event.endMs - event.startMs >= DAY * 60_000

/**
 * Side by side: each block goes into the first column that is free by then.
 * Blocks that touch through others share a width, so columns line up.
 */
export function sideBySide<T extends Span>(blocks: T[]): DayLayout<T> {
  const sorted = [...blocks].sort((a, b) => a.start - b.start || b.end - a.end)
  const day: DayLayout<T> = { shown: [], rest: [] }
  let together: Placed<T>[] = []
  let ends: number[] = [] // of the last block in each column
  const close = () => {
    const isTooMany = ends.length > MOST
    const rest = isTooMany ? together.filter(b => b.column >= MOST - 1) : []
    if (rest.length > 0) {
      day.rest.push({
        start: Math.min(...rest.map(b => b.start)),
        end: Math.max(...rest.map(b => b.end)),
        blocks: rest,
      })
      together = together.filter(b => b.column < MOST - 1)
    }
    for (const block of together) {
      block.columns = Math.min(MOST, ends.length)
      block.isWide =
        !isTooMany &&
        !together.some(
          other =>
            other.column > block.column &&
            other.start < block.start + NAME &&
            other.start < block.end &&
            block.start < other.end
        )
    }
    day.shown.push(...together)
    together = []
    ends = []
  }
  for (const block of sorted) {
    if (ends.every(end => end <= block.start)) close()
    const end = Math.max(block.end, block.start + SHORTEST)
    const free = ends.findIndex(last => last <= block.start)
    const column = free === -1 ? ends.length : free
    ends[column] = end
    together.push({ ...block, column, columns: 1, isWide: true })
  }
  close()
  return day
}
