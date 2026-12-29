/**
 * A deadline as venues give it: a day and an hour, in the user's time or
 * "anywhere on Earth" (AoE, UTC-12). Written "Wed 04:00" and "Dec 30 04:00"
 * everywhere, and read from the same words, with "AoE" after them or not.
 */
import {
  clock,
  daysBetween,
  monthDay,
  parseDate,
  shortDay,
  addDays,
  formatDate,
} from '@/lib/day-label'
import { MONTHS, NTH, readDay, WEEKDAYS } from '@/lib/read-day'

export type Zone = 'mine' | 'aoe'

const BEHIND = 12 // hours AoE is behind UTC
const HOUR = 3_600_000 // ms
export const LAST = '23:59' // what venues mean by a day alone

/** 'Wed 04:00', 'Dec 30 04:00', in the user's time. */
export const dueText = (ms: number, now = Date.now()): string =>
  `${shortDay(new Date(ms), new Date(now))} ${clock(ms)}`

/** 'Dec 29 08:00 AoE' */
export function aoeText(ms: number): string {
  const d = new Date(ms - BEHIND * HOUR)
  const day = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
  // The sign of Etc's zones is the other way round.
  return `${monthDay(day)} ${clock(ms, `Etc/GMT+${BEHIND}`)} AoE`
}

/** As it is typed: with the year where the next such day is another one. */
export function dueTyped(ms: number, today: string): string {
  const away = daysBetween(parseDate(today), new Date(ms))
  return `${monthDay(new Date(ms), away < 0 || away > 300)} ${clock(ms)}`
}

/** The same of a day alone. */
export function dayTyped(day: string, today: string): string {
  const away = daysBetween(parseDate(today), parseDate(day))
  return monthDay(parseDate(day), away < 0 || away > 300)
}

/** A day for an example, far enough not to be taken for a real one. */
export function exampleDay(today: string): string {
  const now = parseDate(today)
  return monthDay(new Date(now.getFullYear(), now.getMonth() + 2, 15))
}

export interface TypedDue {
  day: string // 'YYYY-MM-DD'
  time: string // '04:00'
  hasTime: boolean // an hour was typed
  isAoe: boolean // it says so
}

/** The last such day instead of the next: "dec 5", "fri", "15". One with its
 *  year, or "+3", is only that day. */
function lastDay(words: string, next: string, today: string): string {
  const text = words.trim().toLowerCase()
  if (next <= today || /\d{4}/.test(text)) return next
  const d = parseDate(next)
  if (new RegExp(`^(?:${WEEKDAYS})$`).test(text))
    return formatDate(addDays(d, -7))
  const hasMonth = new RegExp(`\\b(?:${MONTHS})\\b`).test(text)
  const isDayOfMonth = new RegExp(`^\\d{1,2}${NTH}$`).test(text)
  if (!hasMonth && !isDayOfMonth) return next
  // Feb 29 and the 31st are not in every year or month.
  for (let back = 1; back <= 8; back++) {
    const year = d.getFullYear() - (hasMonth ? back : 0)
    const month = d.getMonth() - (hasMonth ? 0 : back)
    const last = new Date(year, month, d.getDate())
    if (last.getDate() === d.getDate() && formatDate(last) <= today)
      return formatDate(last)
  }
  return next
}

const PARTS =
  /^(.*?)(?:[\s,]+(?:at\s+)?(\d{1,2}):(\d{2})\s*(am|pm)?)?(?:[\s,]+(aoe))?$/i

/** "Dec 30 04:00", "fri 5:00 pm", "Dec 30 04:00 AoE", or a day alone, which
 *  lasts until 23:59. null: it cannot be read. */
export function readDue(
  typed: string,
  today: string,
  isPast = false // of something that has been: the last such day
): TypedDue | null {
  const [, words = '', hour, minutes, half, aoe] =
    PARTS.exec(typed.trim()) ?? []
  const next = readDay(words, today)
  if (next === null) return null
  const day = isPast ? lastDay(words, next, today) : next
  const isAoe = aoe !== undefined
  if (hour === undefined || minutes === undefined)
    return { day, time: LAST, hasTime: false, isAoe }
  let hours = Number(hour)
  if (half !== undefined) {
    if (hours < 1 || hours > 12) return null
    hours = (hours % 12) + (half.toLowerCase() === 'pm' ? 12 : 0)
  }
  if (hours > 23 || Number(minutes) > 59) return null
  const time = `${String(hours).padStart(2, '0')}:${minutes}`
  return { day, time, hasTime: true, isAoe }
}

/** Unix ms */
export function momentOf(
  { day, time }: Pick<TypedDue, 'day' | 'time'>,
  zone: Zone
): number {
  const d = parseDate(day)
  const [hours = 0, minutes = 0] = time.split(':').map(Number)
  const parts = [d.getFullYear(), d.getMonth(), d.getDate()] as const
  return zone === 'aoe'
    ? Date.UTC(...parts, hours + BEHIND, minutes)
    : new Date(...parts, hours, minutes).getTime()
}
