/**
 * A typed time of day, or two: "14:00", "14:00-15:30", "下午3点",
 * "下午3点到5点半", "午後3時". The same rules as `domain/clock.rs`, which reads
 * the one a title starts with; both are tested with `clock_cases.json`.
 *
 * Notable rule: "3点" alone is not read. It could be three in the night, in
 * the afternoon, or three points. From 7 on it is the hour of the day.
 */
import { hanNumber, N } from '@/lib/read-day/han'

const EARLY = '上午|早上|早晨|凌晨|午前|朝'
const LATE = '下午|午後|傍晚|晚上|今晚|夜'
const CLOCK = `(${EARLY}|${LATE}|中午)?(?:${N}:(\\d{2})|${N}[点點时時](?:(半)|整|${N}分?)?)`
const ONE = new RegExp(`^${CLOCK}$`)
const BETWEEN = /[-~–〜]|到|至|から/

/** Minutes after midnight, or null. */
function minutesIn(text: string, after?: number): number | null {
  const [, half, hour, past, hanHour, isHalf, hanPast] = ONE.exec(text) ?? []
  const typed = hour ?? hanHour
  if (typed === undefined) return null
  let h = hanNumber(typed)
  const m = isHalf ? 30 : hanNumber(past ?? hanPast ?? '0')
  if (half === undefined) {
    // "下午3点到5点": the second is in the same half of the day.
    if (after !== undefined && h < 12 && after >= 12 * 60) h += 12
    else if (hanHour !== undefined && h < 7 && after === undefined) return null
  } else if (half === '中午') {
    if (h < 11 && h > 2) return null
    h = h < 3 ? h + 12 : h
  } else if (h > 12 || (h === 12 && !/凌晨|午前/.test(half))) return null
  else if (new RegExp(LATE).test(half)) h += 12
  else h %= 12
  return h < 24 && m < 60 ? h * 60 + m : null
}

const written = (minutes: number): string =>
  [Math.floor(minutes / 60), minutes % 60]
    .map(n => String(n).padStart(2, '0'))
    .join(':')

/** 'HH:MM' and, of two, the second; null: it is no time. */
export function readClock(typed: string): [string, string | null] | null {
  const text = typed.normalize('NFKC').replace(/\s/g, '')
  const [from = '', to, more] = text.split(BETWEEN)
  if (more !== undefined) return null
  const start = minutesIn(from)
  if (start === null) return null
  if (to === undefined) return [written(start), null]
  const end = minutesIn(to, start)
  return end === null ? null : [written(start), written(end)]
}
