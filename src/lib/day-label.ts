/**
 * The one place that writes days and times, so the app has one form for them:
 * `shortDay` 'Today', 'Yesterday', 'Fri' or 'Dec 27', and `fullDay` with
 * everything for a tooltip; `clock` '15:07' and `moment` 'Dec 27, 15:07';
 * `dayRange` 'Dec 27 to Jan 3'. In the middle of a sentence they go through
 * `inText`. The year is only written when the day is more than about half a
 * year away: nearer, there is only one it can be. (ast-grep keeps
 * `toLocaleDateString` and the like out of everything else.)
 * And the database's 'YYYY-MM-DD' to a Date and back.
 */
import i18n from '@/i18n/config'

const HALF_YEAR = 183 // days

/** Days from one day to another, whatever the clocks did in between. */
export function daysBetween(from: Date, to: Date): number {
  const day = (d: Date) =>
    Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000
  return day(to) - day(from)
}

export const addDays = (d: Date, days: number): Date =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + days)

/** The first Monday after `d`; a week on when `d` is one. */
export const nextMonday = (d: Date): Date =>
  addDays(d, (8 - d.getDay()) % 7 || 7)

const write = (d: Date, how: Intl.DateTimeFormatOptions): string =>
  d.toLocaleDateString('en', how)

const isFar = (d: Date, today: Date) =>
  Math.abs(daysBetween(today, d)) > HALF_YEAR

/** 'Dec 27', also where words would not do: a range, a calendar's grid. */
export const monthDay = (d: Date, withYear = false): string =>
  write(d, {
    month: 'short',
    day: 'numeric',
    year: withYear ? 'numeric' : undefined,
  })

export function shortDay(d: Date, today: Date): string {
  const away = daysBetween(today, d)
  if (away === 0) return i18n.t('tasks.today')
  if (away === 1) return i18n.t('tasks.tomorrow')
  if (away === -1) return i18n.t('tasks.yesterday')
  // Only days to come: of a past one "Fri" would read as the next.
  if (away > 1 && away < 7) return write(d, { weekday: 'short' })
  return monthDay(d, isFar(d, today))
}

/** 'Sunday, December 27, 2026' */
export const fullDay = (d: Date): string =>
  write(d, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })

/** 'Dec 27 to Jan 3'; a year both have is written once, at the end. */
export function dayRange(from: Date, to: Date, today: Date): string {
  const withYear = isFar(from, today) || isFar(to, today)
  const isOneYear = from.getFullYear() === to.getFullYear()
  return i18n.t('date.range', {
    from: monthDay(from, withYear && !isOneYear),
    to: monthDay(to, withYear),
  })
}

/** 'Dec', 'December', 'December 2026' */
export const monthName = (
  d: Date,
  month: 'short' | 'long',
  withYear = false
): string => write(d, { month, year: withYear ? 'numeric' : undefined })

/** '15:07'. Times are Unix ms. */
export const clock = (ms: number, timeZone?: string): string =>
  new Date(ms).toLocaleTimeString('en', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })

/** 'Today, 15:07', 'Dec 27, 15:07' */
export const dayAndTime = (ms: number, now = Date.now()): string =>
  `${shortDay(new Date(ms), new Date(now))}, ${clock(ms)}`

/** '15:07' for today, else with its day. */
export const moment = (ms: number, now = Date.now()): string =>
  daysBetween(new Date(ms), new Date(now)) === 0
    ? clock(ms)
    : dayAndTime(ms, now)

/** 'Sunday, December 27, 2026, 15:07', for tooltips. */
export const fullMoment = (ms: number): string =>
  `${fullDay(new Date(ms))}, ${clock(ms)}`

/** For the middle of a sentence: 'today', 'yesterday, 15:07', still 'Dec 27'. */
export const inText = (label: string): string =>
  (['today', 'tomorrow', 'yesterday'] as const).some(word =>
    label.startsWith(i18n.t(`tasks.${word}`))
  )
    ? label.charAt(0).toLowerCase() + label.slice(1)
    : label

/** 'YYYY-MM-DD' -> a local Date at midnight (not UTC, which would shift the day). */
export function parseDate(date: string): Date {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1)
}

/** A local Date -> 'YYYY-MM-DD'. */
export function formatDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
