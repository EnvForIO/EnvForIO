import { describe, expect, it } from 'vitest'
import type { CalendarEvent, Task } from '@/lib/tauri-bindings'
import {
  dayEnd,
  dayStart,
  eventsBeside,
  eventsOn,
  ownTime,
  startLabel,
  whenLabel,
} from './events'

const event = (
  startMs: number,
  endMs: number,
  allDay = false
): CalendarEvent => ({
  id: startMs,
  calendarId: 1,
  color: '#0071e3',
  title: 'x',
  location: '',
  startMs,
  endMs,
  allDay,
  taskId: null,
})

describe('calendar events', () => {
  const nov20 = dayStart('2026-11-20')
  const hour = 3_600_000

  it('places an event on every local day it touches', () => {
    const meeting = event(nov20 + 9 * hour, nov20 + 10 * hour)
    const overnight = event(nov20 + 22 * hour, nov20 + 26 * hour)
    const holiday = event(nov20, dayEnd('2026-11-20'), true)
    const all = [meeting, overnight, holiday]
    expect(eventsOn(all, '2026-11-20')).toEqual(all)
    expect(eventsOn(all, '2026-11-21')).toEqual([overnight])
    expect(eventsOn(all, '2026-11-19')).toEqual([])
  })

  it('shows the start time only on the first day of a timed event', () => {
    const overnight = event(nov20 + 22 * hour, nov20 + 26 * hour)
    expect(startLabel(overnight, '2026-11-20')).toBe('22:00')
    expect(startLabel(overnight, '2026-11-21')).toBe('')
    expect(
      startLabel(event(nov20, nov20 + 24 * hour, true), '2026-11-20')
    ).toBe('')
  })

  it('leaves out an event that stands there as a task', () => {
    const lecture = { ...event(nov20 + 9 * hour, nov20 + 10 * hour), taskId: 7 }
    const task = (scheduledDate: string) => [{ id: 7, scheduledDate } as Task]
    const beside = (date: string) =>
      eventsBeside([lecture], task(date), '2026-11-20')
    expect(beside('2026-11-20')).toEqual([])
    expect(beside('2026-11-23')).toEqual([lecture])
  })

  it('says when an event is, over several days too', () => {
    const at = (h: number, d = 0) => nov20 + (d * 24 + h) * hour
    const said = (from: number, to: number, isAllDay = false) =>
      whenLabel(event(from, to, isAllDay), new Date(2026, 10, 20, 8))
    expect(said(at(9), at(10))).toBe('Today, 09:00 to 10:00')
    expect(said(at(9), at(9))).toBe('Today, 09:00')
    expect(said(at(22), at(2, 1))).toBe('Today, 22:00 to tomorrow, 02:00')
    expect(said(nov20, at(0, 1), true)).toBe('Today')
    expect(said(nov20, at(0, 3), true)).toBe('Nov 20 to Nov 22')
  })

  it('gives the time where it was written only when it is another', () => {
    const meeting = event(nov20 + 9 * hour, nov20 + 10 * hour)
    // ast-grep-ignore
    const here = new Intl.DateTimeFormat().resolvedOptions().timeZone
    expect(ownTime(meeting, here)).toBeNull()
    expect(ownTime(meeting, null)).toBeNull()
    expect(ownTime(meeting, 'Middle/Earth')).toBeNull()
    // No place is 13 hours ahead of both of these.
    const far = ['Pacific/Kiritimati', 'Pacific/Pago_Pago']
    expect(far.map(zone => ownTime(meeting, zone)?.place)).toContain(
      ownTime(meeting, 'Pacific/Pago_Pago') ? 'Pago Pago' : 'Kiritimati'
    )
  })
})
