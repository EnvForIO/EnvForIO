/**
 * Which days each view shows. Weeks start on Monday. `weeks` is the anchor's
 * week and four more, moving week by week, so it is always about what comes;
 * the month view shows whole weeks (days of the neighbouring months too).
 */
import i18n from '@/i18n/config'
import { monthName, isYearFirst } from '@/lib/day-label'
import { formatDate, parseDate } from '@/pages/tasks/dates'

export type CalendarMode = 'weeks' | 'month' | 'week' | 'gantt'

const ROLLING_WEEKS = 5

export interface CalendarRange {
  weeks: string[][] // rows of 7 'YYYY-MM-DD', Monday first
  from: string
  to: string
}

const addDays = (date: Date, n: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + n)
const mondayOf = (date: Date) => addDays(date, -((date.getDay() + 6) % 7))

export function calendarRange(
  mode: CalendarMode,
  anchor: string
): CalendarRange {
  if (mode === 'gantt') return calendarRange('month', anchor)
  const day = parseDate(anchor)
  let first: Date
  let last: Date
  if (mode !== 'month') {
    first = mondayOf(day)
    last = addDays(first, 7 * (mode === 'week' ? 1 : ROLLING_WEEKS) - 1)
  } else {
    first = mondayOf(new Date(day.getFullYear(), day.getMonth(), 1))
    last = addDays(
      mondayOf(new Date(day.getFullYear(), day.getMonth() + 1, 0)),
      6
    )
  }
  const weeks: string[][] = []
  for (let monday = first; monday <= last; monday = addDays(monday, 7)) {
    weeks.push(
      Array.from({ length: 7 }, (_, i) => formatDate(addDays(monday, i)))
    )
  }
  return { weeks, from: formatDate(first), to: formatDate(last) }
}

/** The anchor one month or one week earlier (-1) or later (+1). */
export function shiftAnchor(
  mode: CalendarMode,
  anchor: string,
  step: -1 | 1
): string {
  const day = parseDate(anchor)
  return formatDate(
    mode === 'month' || mode === 'gantt'
      ? new Date(day.getFullYear(), day.getMonth() + step, 1)
      : addDays(day, 7 * step)
  )
}

/** The months on screen: "December 2026", and short where there are two:
 *  "Nov to Dec 2026", "Dec 2026 to Jan 2027". */
export function rangeTitle(mode: CalendarMode, anchor: string): string {
  if (mode === 'gantt') return i18n.t('calendar.mode.gantt')
  if (mode === 'month') return monthName(parseDate(anchor), 'long', true)
  const range = calendarRange(mode, anchor)
  const from = parseDate(range.from)
  const to = parseDate(range.to)
  const isOneYear = from.getFullYear() === to.getFullYear()
  if (isOneYear && from.getMonth() === to.getMonth())
    return monthName(to, 'long', true)
  return i18n.t('date.range', {
    from: monthName(from, 'short', !isOneYear || isYearFirst()),
    to: monthName(to, 'short', !(isOneYear && isYearFirst())),
  })
}

/** Row heights: a week whose fullest day has more items gets more of the
 *  height, up to a point; the others keep room for two events or one long name. */
export function weekRows(fullest: number[]): string {
  const share = (items: number) => 1 + Math.min(8, Math.max(3, items))
  return fullest.map(items => `minmax(5.5rem, ${share(items)}fr)`).join(' ')
}

/** How many of a day's items to show in `height`, leaving a line for "+3
 * more" when not all fit. */
export function fitting(
  count: number,
  height: number,
  item: number,
  gap: number
): number {
  const rows = Math.floor((height + gap) / (item + gap))
  return count <= rows ? count : Math.max(0, rows - 1)
}

/** Which titles take a second line when `room` of them may: of those too long
 *  for a line of `letters` first the ones that are whole on two, then the
 *  longer ones, each from the top. A Chinese character is two letters wide. */
export function inTwoLines(
  titles: string[],
  letters: number,
  room: number
): boolean[] {
  const widths = titles.map(
    title => title.length + (title.match(/[\u2e80-\uffef]/g)?.length ?? 0)
  )
  const all = widths.map((_, at) => at)
  const wide = (at: number) => widths[at] ?? 0
  const chosen = [
    ...all.filter(at => wide(at) > letters && wide(at) <= 2 * letters),
    ...all.filter(at => wide(at) > 2 * letters),
  ].slice(0, Math.max(0, room))
  return all.map(at => chosen.includes(at))
}
