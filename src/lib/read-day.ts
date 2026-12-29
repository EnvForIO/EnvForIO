/**
 * Reading a typed day: "fri", "tomorrow", "jan 15", "+3". Used by the date
 * fields and, for a day at the end of a title, by `pages/tasks/read-title.ts`.
 *
 * Notable rules:
 * - a weekday is the next one after today, a day without a year the next
 *   such day, today included
 * - only a day written with its year can be in the past; `readPastDay` is
 *   the other way round, for a day something happened on
 * - "1/2" is not read: day and month cannot be told apart
 */
import { addDays, formatDate, nextMonday, parseDate } from '@/lib/day-label'

export const WEEKDAYS =
  'sun(?:day)?|mon(?:day)?|tue(?:sday|s)?|wed(?:nesday)?|thu(?:rsday|rs|r)?|fri(?:day)?|sat(?:urday)?'
export const MONTHS =
  'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?'
export const NTH = '(?:st|nd|rd|th)?'

const SHORT_DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const SHORT_MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(
  ' '
)

const WEEKDAY = new RegExp(`^(?:${WEEKDAYS})$`)
const AWAY = /^(?:\+(\d{1,3})|(?:\+|in )?(\d{1,3}) ?(d|days?|w|weeks?))$/
const DAY_OF_MONTH = new RegExp(`^(\\d{1,2})${NTH}$`)
const MONTH_DAY = new RegExp(`^(${MONTHS}) (\\d{1,2})${NTH}(?: (\\d{4}))?$`)
const DAY_MONTH = new RegExp(`^(\\d{1,2})${NTH} (${MONTHS})(?: (\\d{4}))?$`)
const ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})$/

/** That day, or null when there is none, such as Feb 31. `month` from 0. */
function dayIn(year: number, month: number, day: number): string | null {
  if (year < 2000 || year > 2100) return null
  const date = new Date(year, month, day)
  return date.getMonth() === month && date.getDate() === day
    ? formatDate(date)
    : null
}

const plain = (typed: string): string =>
  typed
    .toLowerCase()
    .replace(/[\s,]+/g, ' ')
    .trim()

export function readDay(
  typed: string,
  today: string | undefined // undefined = not known yet: only a full date is read
): string | null {
  const text = plain(typed)

  const iso = ISO.exec(text)
  if (iso) return dayIn(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]))
  const [, monthFirst, dayAfter, yearA] = MONTH_DAY.exec(text) ?? []
  const [, dayFirst, monthAfter, yearB] = DAY_MONTH.exec(text) ?? []
  const month = SHORT_MONTHS.indexOf(
    (monthFirst ?? monthAfter ?? '').slice(0, 3)
  )
  const day = Number(dayAfter ?? dayFirst)
  const year = yearA ?? yearB
  if (year !== undefined) return dayIn(Number(year), month, day)

  if (today === undefined) return null
  const now = parseDate(today)
  if (month !== -1) {
    // This year's, or next year's once that has passed.
    return (
      [0, 1]
        .map(more => dayIn(now.getFullYear() + more, month, day))
        .find(date => date !== null && date >= today) ?? null
    )
  }
  if (text === 'today' || text === 'tod') return today
  if (text === 'tomorrow' || text === 'tom') return formatDate(addDays(now, 1))
  if (text === 'next week') return formatDate(nextMonday(now))
  if (WEEKDAY.test(text)) {
    const weekday = SHORT_DAYS.indexOf(text.slice(0, 3))
    return formatDate(addDays(now, (weekday - now.getDay() + 7) % 7 || 7))
  }
  const [, days, count, unit = ''] = AWAY.exec(text) ?? []
  if (days ?? count)
    return formatDate(
      addDays(now, Number(days ?? count) * (unit.startsWith('w') ? 7 : 1))
    )
  const nth = DAY_OF_MONTH.exec(text)
  // Two months without that day never follow each other: 3 are enough.
  for (let more = 0; nth && more < 3; more++) {
    const first = new Date(now.getFullYear(), now.getMonth() + more, 1)
    const date = dayIn(first.getFullYear(), first.getMonth(), Number(nth[1]))
    if (date !== null && date >= today) return date
  }
  return null
}

/**
 * The same for a day that has been: "oct 8", "fri" and "15" are the last
 * ones, today included. Null also for one that is still to come.
 */
export function readPastDay(
  typed: string,
  today: string | undefined
): string | null {
  const text = plain(typed)
  if (today === undefined) return readDay(typed, today)
  const now = parseDate(today)
  if (text === 'yesterday') return formatDate(addDays(now, -1))
  const next = readDay(typed, today)
  if (next === null || next <= today) return next

  const d = parseDate(next)
  const latest = (days: (string | null)[]) =>
    days.find(day => day !== null && day <= today) ?? null
  if (WEEKDAY.test(text)) return formatDate(addDays(d, -7))
  if (DAY_OF_MONTH.test(text))
    // As above: 3 months are enough.
    return latest(
      [0, 1, 2].map(back => {
        const first = new Date(now.getFullYear(), now.getMonth() - back, 1)
        return dayIn(first.getFullYear(), first.getMonth(), d.getDate())
      })
    )
  if (!/\d{4}/.test(text) && (MONTH_DAY.test(text) || DAY_MONTH.test(text)))
    return latest(
      [0, 1].map(back =>
        dayIn(now.getFullYear() - back, d.getMonth(), d.getDate())
      )
    )
  return null
}
