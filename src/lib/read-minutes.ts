/**
 * Typed estimates: "45m", "2h", "1h30m", "1.5h", or a bare number of
 * minutes. The same rules as `domain/duration.rs`, which has the last word
 * when one is saved; both are tested with `duration_cases.json`.
 */
import { formatMinutes } from '@/lib/duration'

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/

const numberIn = (text: string) => (NUMBER.test(text) ? Number(text) : NaN)

/** Whole minutes, or null when it is no estimate or none above zero. */
export function readMinutes(typed: string): number | null {
  const text = typed.trim().toLowerCase().replaceAll(' ', '')
  // An hours part, then a minutes part; one of them can be missing.
  const [, hours, minutes] = /^(?:(.*?)h)?(?:(.*?)m(?:in)?)?$/.exec(text) ?? []
  const total = NUMBER.test(text)
    ? Number(text)
    : hours === undefined && minutes === undefined
      ? NaN
      : numberIn(hours ?? '0') * 60 + numberIn(minutes ?? '0')
  const rounded = Math.round(total)
  return rounded >= 1 && Number.isFinite(rounded) ? rounded : null
}

/** A day's hours: "6h", "7h 30m", or a bare number of hours, up to 24; 0 is a
 *  day off. Null when empty or no such time. */
export function readHours(typed: string): number | null {
  const text = typed.trim()
  if (/^0+(?:\.0*)?\s*[hm]?$/i.test(text)) return 0
  const minutes = readMinutes(/^[\d.]+$/.test(text) ? `${text}h` : text)
  return minutes !== null && minutes <= 24 * 60 ? minutes : null
}

/** The time a day has, in its field: "6h", and "0h" for a day off. */
export const hoursText = (minutes: number): string =>
  minutes === 0 ? '0h' : formatMinutes(minutes)

const QUARTER = 15 // minutes
const FIRST = 30 // minutes, in an empty field

/** An estimate one step up or down, `by` in minutes, from the next full
 *  quarter. What cannot be read stays as it is. */
export function stepMinutes(typed: string, by: number): string {
  if (typed.trim() === '') return formatMinutes(FIRST)
  const now = readMinutes(typed)
  if (now === null) return typed
  const round = by > 0 ? Math.floor : Math.ceil
  return formatMinutes(Math.max(QUARTER, round(now / QUARTER) * QUARTER + by))
}
