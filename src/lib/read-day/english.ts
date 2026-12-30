/** Days in English: "fri", "tomorrow", "jan 15", "15 jan 2027", "+3", "2w". */
import type { Said } from './said'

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

const WORDS: Record<string, Said> = {
  today: { kind: 'away', days: 0 },
  tod: { kind: 'away', days: 0 },
  tomorrow: { kind: 'away', days: 1 },
  tom: { kind: 'away', days: 1 },
  yesterday: { kind: 'away', days: -1 },
  'next week': { kind: 'week', week: 1 },
}

const date = (month: string, day: string, year?: string): Said => ({
  kind: 'date',
  month: SHORT_MONTHS.indexOf(month.slice(0, 3)),
  day: Number(day),
  year: year === undefined ? undefined : Number(year),
})

/** `text` as `plain` gives it. */
export function englishDay(text: string): Said | null {
  const word = Object.hasOwn(WORDS, text) ? WORDS[text] : undefined
  if (word) return word
  const [, month, day, year] = MONTH_DAY.exec(text) ?? []
  if (month && day) return date(month, day, year)
  const [, dayFirst, monthAfter, yearAfter] = DAY_MONTH.exec(text) ?? []
  if (dayFirst && monthAfter) return date(monthAfter, dayFirst, yearAfter)
  if (WEEKDAY.test(text))
    return { kind: 'weekday', day: SHORT_DAYS.indexOf(text.slice(0, 3)) }
  const [, days, count, unit = ''] = AWAY.exec(text) ?? []
  if (days ?? count)
    return {
      kind: 'away',
      days: Number(days ?? count) * (unit.startsWith('w') ? 7 : 1),
    }
  const nth = DAY_OF_MONTH.exec(text)
  return nth ? { kind: 'nth', day: Number(nth[1]) } : null
}
