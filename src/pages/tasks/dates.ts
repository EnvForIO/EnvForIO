/**
 * Turning the database's 'YYYY-MM-DD' strings into what the task views show.
 * Display only: which day "today" is comes from Rust (`useToday`).
 */
import type { TFunction } from 'i18next'
import {
  addDays,
  daysBetween,
  formatDate,
  fullDay,
  inText,
  nextMonday,
  parseDate,
  shortDay,
} from '@/lib/day-label'

export { formatDate, parseDate }

/** 'Today', 'Yesterday', 'Fri' or 'Jan 12': see `shortDay`. Where it stands
 *  alone, `DayText` adds the full date on hover. */
export const shortDate = (date: string, today: string | undefined): string =>
  shortDay(parseDate(date), today ? parseDate(today) : new Date())

/** 'today' or 'Jan 12', for the middle of a sentence. */
export const dateInText = (date: string, today: string | undefined): string =>
  inText(shortDate(date, today))

/** 'Tuesday, January 12, 2027', for tooltips. */
export const fullDate = (date: string): string => fullDay(parseDate(date))

/** 'Due tomorrow', 'Do on Jan 12': a date with what it is for, in a phrase. */
export function dateWith(
  t: TFunction,
  what: 'due' | 'doOn',
  date: string,
  today: string | undefined
): string {
  const day = { date: dateInText(date, today) }
  // Not "Do on tomorrow".
  const isWord = today !== undefined && Math.abs(daysTo(date, today)) <= 1
  if (what === 'doOn' && isWord) return t('tasks.doLabel', day)
  return t(`tasks.${what}Label`, day)
}

/** 'ends Jan 6', 'ends tomorrow' or, once over, 'ended Dec 20'. */
export function phaseEnd(
  t: TFunction,
  date: string,
  today: string | undefined
): string {
  const away = today === undefined ? null : daysTo(date, today)
  if (away === 0) return t('projects.phaseEndsToday')
  if (away === 1) return t('projects.phaseEndsTomorrow')
  const isOver = away !== null && away < 0
  return t(isOver ? 'projects.phaseEnded' : 'projects.phaseEnds', {
    date: shortDate(date, today),
  })
}

/** Days from today to a date; negative when it has passed. */
export const daysTo = (date: string, today: string): number =>
  daysBetween(parseDate(today), parseDate(date))

export const tomorrowOf = (today: string): string =>
  formatDate(addDays(parseDate(today), 1))

export const nextWeekOf = (today: string): string =>
  formatDate(nextMonday(parseDate(today)))

/** Dates compare correctly as strings because they are zero-padded ISO dates. */
export const isOverdue = (due: string | null, today: string | undefined) =>
  due !== null && today !== undefined && due < today
