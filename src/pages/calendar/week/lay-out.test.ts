import { describe, expect, it } from 'vitest'
import type { CalendarEvent } from '@/lib/tauri-bindings'
import { dayStart } from '../events'
import { DAY, eventSpan, isWholeDay, sideBySide, timeOf } from './lay-out'

const hours = (start: number, end: number) => ({
  start: start * 60,
  end: end * 60,
})
const places = (...blocks: ReturnType<typeof hours>[]) =>
  sideBySide(blocks).shown.map(b => [b.start / 60, b.column, b.columns])

describe('the hours of a day', () => {
  it('puts blocks at the same time side by side', () => {
    expect(places(hours(9, 10), hours(10, 11))).toEqual([
      [9, 0, 1],
      [10, 0, 1],
    ])
    // The third starts when the second has ended, and takes its place.
    expect(places(hours(9, 12), hours(9, 10), hours(10, 11))).toEqual([
      [9, 0, 2],
      [9, 1, 2],
      [10, 1, 2],
    ])
  })

  it('lets a block go under one that starts well after it', () => {
    const wide = (...blocks: ReturnType<typeof hours>[]) =>
      sideBySide(blocks).shown.map(b => b.isWide)
    expect(wide(hours(10, 11.5), hours(11, 12))).toEqual([true, true])
    expect(wide(hours(10, 11.5), hours(10, 11))).toEqual([false, true])
  })

  it('has one block for what is too much at once', () => {
    const programme = Array.from({ length: 9 }, (_, i) => hours(9 + i / 4, 12))
    const { shown, rest } = sideBySide([...programme, hours(13, 14)])
    expect(shown.map(b => [b.column, b.columns])).toEqual([
      [0, 3],
      [1, 3],
      [0, 1],
    ])
    expect(rest).toHaveLength(1)
    expect(rest[0]).toMatchObject({ start: 9.5 * 60, end: 12 * 60 })
    expect(rest[0]?.blocks).toHaveLength(7)
  })

  it('leaves room for the name of a block without a length', () => {
    expect(places(hours(9, 9), hours(9.25, 10))).toEqual([
      [9, 0, 2],
      [9.25, 1, 2],
    ])
  })

  it('shows the part of an event that is on the day', () => {
    const at = (date: string, hour: number) => dayStart(date) + hour * 3_600_000
    const night = {
      startMs: at('2026-11-20', 22),
      endMs: at('2026-11-21', 2),
      allDay: false,
    } as CalendarEvent
    expect(eventSpan(night, '2026-11-20')).toEqual(hours(22, 24))
    expect(eventSpan(night, '2026-11-21')).toEqual(hours(0, 2))
    expect(isWholeDay(night)).toBe(false)
    expect(isWholeDay({ ...night, endMs: at('2026-11-22', 9) })).toBe(true)
  })

  it('writes times', () => {
    expect([timeOf(0), timeOf(9 * 60 + 5), timeOf(DAY - 15)]).toEqual([
      '00:00',
      '09:05',
      '23:45',
    ])
  })
})
