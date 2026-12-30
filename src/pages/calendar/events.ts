/**
 * External calendar events on the calendar grid: which local days an
 * event covers, and how its time reads. Event times are Unix ms; days are
 * 'YYYY-MM-DD' in local time, as the grid uses.
 */
import i18n from '@/i18n/config'
import { clock, dayAndTime, dayRange, inText, shortDay } from '@/lib/day-label'
import type { CalendarEvent, Task } from '@/lib/tauri-bindings'
import { formatDate, parseDate } from '@/pages/tasks/dates'

type Span = Pick<CalendarEvent, 'startMs' | 'endMs' | 'allDay'>

/** Local midnight of a date, in Unix ms. */
export const dayStart = (date: string) => parseDate(date).getTime()

/** Local midnight of the day after a date (handles daylight-saving days). */
export function dayEnd(date: string): number {
  const next = parseDate(date)
  next.setDate(next.getDate() + 1)
  return next.getTime()
}

/** The local day of a moment. */
export const dayOf = (ms: number) => formatDate(new Date(ms))

/** That day in words: "Today", "Nov 20". */
export const dayText = (ms: number) => shortDay(new Date(ms), new Date())

/** Events that touch a local day: all-day ones first, then by start. */
export function eventsOn(events: CalendarEvent[], date: string) {
  const from = dayStart(date)
  const to = dayEnd(date)
  return events.filter(
    e => e.startMs < to && Math.max(e.endMs, e.startMs + 1) > from
  )
}

/** The same without those that stand there as a task already. The event of a
 *  task that was planned for another day stays: it still takes place. */
export const eventsBeside = (
  events: CalendarEvent[],
  tasks: Task[],
  date: string
) =>
  eventsOn(events, date).filter(
    e => !tasks.some(t => t.id === e.taskId && t.scheduledDate === date)
  )

/** "09:00" on its first day, "" for all-day events and later days. */
export const startLabel = (e: Span, date: string) =>
  e.allDay || e.startMs < dayStart(date) ? '' : clock(e.startMs)

/** "09:00 to 10:30", "09:00" without a length; "" for all-day events. */
export function spanLabel(e: Span, timeZone?: string) {
  if (e.allDay) return ''
  const from = clock(e.startMs, timeZone)
  return e.endMs > e.startMs
    ? i18n.t('date.range', { from, to: clock(e.endMs, timeZone) })
    : from
}

/** "Today, 09:00 to 10:30", "Nov 20 to Nov 22". */
export function whenLabel(e: Span, now = new Date()): string {
  const first = new Date(e.startMs)
  // An all-day event ends at the midnight after its last day.
  const last = new Date(Math.max(e.startMs, e.endMs - 1))
  const isOneDay = first.toDateString() === last.toDateString()
  if (e.allDay)
    return isOneDay ? shortDay(first, now) : dayRange(first, last, now)
  if (isOneDay)
    return i18n.t('date.withTime', {
      day: shortDay(first, now),
      time: spanLabel(e),
    })
  return i18n.t('date.range', {
    from: dayAndTime(e.startMs, now.getTime()),
    to: inText(dayAndTime(e.endMs, now.getTime())),
  })
}

/** The place, of an online meeting only the site: "ethz.zoom.us". */
export const placeLabel = (location: string): string =>
  /^https?:\/\/([^/\s]+)\S*$/.exec(location)?.[1] ?? location

/** Its time where it was written, when clocks there show another one than
 *  here: { time: "15:00 to 16:00", place: "London" }. */
export function ownTime(e: Span, zone: string | null) {
  if (e.allDay || zone === null) return null
  try {
    const time = spanLabel(e, zone)
    if (time === spanLabel(e)) return null
    const city = zone.split('/').at(-1)?.replaceAll('_', ' ') ?? zone
    return { time, place: /^[+-]/.test(city) ? `UTC${city}` : city }
  } catch {
    return null // a zone this web view does not know
  }
}
