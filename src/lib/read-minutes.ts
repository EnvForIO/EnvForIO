/**
 * Typed estimates: "45m", "2h", "1h30m", "1.5h", "2小时", "1个半小时",
 * "1時間30分", or a bare number of minutes. The same rules as `domain/duration.rs`, which has the last word
 * when one is saved; both are tested with `duration_cases.json`.
 */
import i18n from '@/i18n/config'
import { formatMinutes } from '@/lib/duration'
import { hanNumber, N } from '@/lib/read-day/han'

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/

const numberIn = (text: string) => (NUMBER.test(text) ? Number(text) : NaN)

const HAN_HOUR = '(?:小时|小時|時間|钟头|鐘頭)'
const HAN_COUNT = `(?:(\\d*\\.\\d+)|${N})`
// "1个半小时" and "1時間半" are both an hour and a half.
const HAN = new RegExp(
  `^(?:${HAN_COUNT}(?:个|個)?(半)?${HAN_HOUR}(半)?)?(?:${N}(?:分钟|分鐘|分))?$`
)
const HAN_HALF = new RegExp(`^半(?:个|個)?${HAN_HOUR}$`)

function hanMinutes(text: string): number {
  if (HAN_HALF.test(text)) return 30
  const [, part, whole, half, halfAfter, minutes] = HAN.exec(text) ?? []
  if ((half && halfAfter) || (halfAfter && minutes)) return NaN
  const hours = part ? Number(part) : whole ? hanNumber(whole) : 0
  if (!part && !whole && !minutes) return NaN
  return (
    hours * 60 +
    (half || halfAfter ? 30 : 0) +
    (minutes ? hanNumber(minutes) : 0)
  )
}

/** Whole minutes, or null when it is no estimate or none above zero. */
export function readMinutes(typed: string): number | null {
  const text = typed.normalize('NFKC').toLowerCase().replace(/\s/g, '')
  // An hours part, then a minutes part; one of them can be missing.
  const [, hours, minutes] = /^(?:(.*?)h)?(?:(.*?)m(?:in)?)?$/.exec(text) ?? []
  const total = NUMBER.test(text)
    ? Number(text)
    : hours === undefined && minutes === undefined
      ? hanMinutes(text)
      : numberIn(hours ?? '0') * 60 + numberIn(minutes ?? '0')
  const rounded = Math.round(total)
  return rounded >= 1 && Number.isFinite(rounded) ? rounded : null
}

/** A day's hours: "6h", "7h 30m", or a bare number of hours, up to 24; 0 is a
 *  day off. Null when empty or no such time. */
export function readHours(typed: string): number | null {
  const text = typed.normalize('NFKC').trim()
  if (/^0+(?:\.0*)?\s*(?:[hm]|小时|小時|時間|分钟|分鐘|分)?$/i.test(text))
    return 0
  const minutes = readMinutes(/^[\d.]+$/.test(text) ? `${text}h` : text)
  return minutes !== null && minutes <= 24 * 60 ? minutes : null
}

/** The time a day has, in its field: "6h", and "0h" for a day off. */
export const hoursText = (minutes: number): string =>
  minutes === 0 ? i18n.t('duration.hours', { h: 0 }) : formatMinutes(minutes)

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
