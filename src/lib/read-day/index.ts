/**
 * Reading a typed day: "fri", "tomorrow", "jan 15", "+3"; "周五", "明天",
 * "1月15日". Used by the date fields and, for a day in a title, by
 * `pages/tasks/read-title.ts`. Every form works in every language.
 *
 * Notable rules:
 * - a weekday is the next one after today, a day without a year the next
 *   such day, today included
 * - only a day written with its year can be in the past; `readPastDay` is
 *   the other way round, for a day something happened on
 * - "1/2" is not read in English: day and month cannot be told apart. In
 *   Chinese and Japanese the month is always first
 */
import i18n from '@/i18n/config'
import { addDays, formatDate, parseDate } from '@/lib/day-label'
import { englishDay } from './english'
import { hanDay } from './han'
import { plain, type Said } from './said'

export { MONTHS, NTH, WEEKDAYS } from './english'

const ISO = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/
const MONTH_FIRST = /^(\d{1,2})[/.](\d{1,2})$/

function saidIn(text: string): Said | null {
  const [, year, month, day] = ISO.exec(text) ?? []
  if (year)
    return {
      kind: 'date',
      year: Number(year),
      month: Number(month) - 1,
      day: Number(day),
    }
  const slashed = MONTH_FIRST.exec(text)
  if (slashed && /^(zh|ja)/.test(i18n.language))
    return {
      kind: 'date',
      month: Number(slashed[1]) - 1,
      day: Number(slashed[2]),
    }
  return englishDay(text) ?? hanDay(text)
}

/** That day, or null when there is none, such as Feb 31. `month` from 0. */
function dayIn(year: number, month: number, day: number): string | null {
  if (year < 2000 || year > 2100) return null
  const date = new Date(year, month, day)
  return date.getMonth() === month && date.getDate() === day
    ? formatDate(date)
    : null
}

/** The nearest such day from today on (`way` 1) or back (-1), today included. */
function nearest(said: Said, today: string, way: 1 | -1): string | null {
  const now = parseDate(today)
  const [y, m] = [now.getFullYear(), now.getMonth()]
  const isOn = (day: string | null) =>
    day !== null && (way === 1 ? day >= today : day <= today)
  const first = (days: (string | null)[]) => days.find(isOn) ?? null
  const day = (d: Date) => first([formatDate(d)])

  switch (said.kind) {
    case 'date':
      // This year's, or the one after or before it; back also to a Feb 29.
      return first(
        (way === 1 ? [0, 1] : [0, 1, 2, 3, 4, 5, 6, 7, 8]).map(n =>
          dayIn(y + n * way, said.month, said.day)
        )
      )
    case 'nth':
      // Two months without that day never follow each other: 3 are enough.
      return first(
        [0, 1, 2].map(n => {
          const month = new Date(y, m + n * way, 1)
          return dayIn(month.getFullYear(), month.getMonth(), said.day)
        })
      )
    case 'away':
      return day(addDays(now, said.days))
    case 'months': {
      // From Jan 31 a month on is the end of February.
      const last = new Date(y, m + said.count + 1, 0).getDate()
      return day(new Date(y, m + said.count, Math.min(now.getDate(), last)))
    }
    case 'weekday': {
      if (said.week !== undefined)
        return day(addDays(mondayOf(now, said.week), (said.day + 6) % 7))
      // Not today itself when it is to come: "fri" on a Friday is the next.
      const ahead = (said.day - now.getDay() + 7) % 7
      return day(addDays(now, way === 1 ? ahead || 7 : ahead && ahead - 7))
    }
    case 'week':
      return day(mondayOf(now, said.week))
    case 'monthEnd':
      return day(new Date(y, m + said.month + 1, 0))
    case 'yearEnd':
      return day(new Date(y, 11, 31))
  }
}

const mondayOf = (d: Date, week: number): Date =>
  addDays(d, week * 7 - ((d.getDay() + 6) % 7))

function read(
  typed: string,
  today: string | undefined, // undefined = not known yet: only a full date is read
  way: 1 | -1
): string | null {
  const said = saidIn(plain(typed))
  if (said === null) return null
  if (said.kind === 'date' && said.year !== undefined) {
    const day = dayIn(said.year, said.month, said.day)
    const isToCome = day !== null && today !== undefined && day > today
    return way === -1 && isToCome ? null : day
  }
  return today === undefined ? null : nearest(said, today, way)
}

export const readDay = (
  typed: string,
  today: string | undefined
): string | null => read(typed, today, 1)

/**
 * The same for a day that has been: "oct 8", "fri" and "15" are the last
 * ones, today included. Null also for one that is still to come.
 */
export const readPastDay = (
  typed: string,
  today: string | undefined
): string | null => read(typed, today, -1)
