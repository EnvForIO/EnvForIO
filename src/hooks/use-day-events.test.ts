import { expect, it } from 'vitest'
import type { CalendarEvent } from '@/lib/tauri-bindings'
import { splitOver } from './use-day-events'

const event = (id: number, startMs: number, endMs: number, taskId?: number) =>
  ({ id, startMs, endMs, taskId: taskId ?? null }) as CalendarEvent

it('folds what is over and leaves out what is a task', () => {
  const { over, toCome } = splitOver(
    [event(1, 0, 10), event(2, 5, 30), event(3, 40, 40), event(4, 0, 50, 7)],
    20
  )
  expect(over.map(e => e.id)).toEqual([1])
  expect(toCome.map(e => e.id)).toEqual([2, 3])
})
