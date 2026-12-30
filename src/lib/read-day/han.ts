/**
 * Days in Chinese, simplified and traditional, and Japanese: "明天", "周五",
 * "下週三", "3天后", "月底", "1月15日"; "明後日", "来週水曜", "3日後", "月末".
 * All in one table: no word means one day in one language and another in the
 * next, and people mix them.
 */
import type { Said } from './said'

// ---------------------------------------------------------------------------
// Numbers, as digits or in words up to 99

const DIGITS = '〇一二三四五六七八九'
/** A number in a pattern, for `hanNumber`. */
export const N = '(\\d{1,3}|[一二两兩三四五六七八九十]{1,3})'

export function hanNumber(text: string): number {
  if (/^\d+$/.test(text)) return Number(text)
  const digit = (s: string) => DIGITS.indexOf(s.replace(/[两兩]/, '二'))
  const [tens = '', ones, more] = text.split('十')
  if (tens.length > 1 || more !== undefined) return NaN
  if (ones === undefined) return digit(tens)
  if (ones.length > 1) return NaN
  return (tens === '' ? 1 : digit(tens)) * 10 + (ones === '' ? 0 : digit(ones))
}

// ---------------------------------------------------------------------------
// Words for days

const AWAY: [RegExp, number][] = [
  [/^(?:今天|今日|きょう)$/, 0],
  [/^(?:明天|明日|あした|あす)$/, 1],
  [/^(?:后天|後天|明后天|明後天|明後日|あさって)$/, 2],
  [/^(?:大后天|大後天|明々後日|しあさって)$/, 3],
  [/^(?:昨天|昨日|きのう)$/, -1],
  [/^(?:前天|一昨日|おととい)$/, -2],
]

const WEEK_DAYS = '日一二三四五六'
const YOBI = '日月火水木金土'
const GE = '(?:个|個)?'
// 这周五, 下下週三, 上周日
const ZH_WEEKDAY = new RegExp(
  `^(这|這|本|下下|下|上)?${GE}(?:周|週|星期|礼拜|禮拜)([${WEEK_DAYS}天])$`
)
const JA_WEEKDAY =
  /^(?:(今週|来週|來週|再来週|先週)の?)?([日月火水木金土])曜日?$/
const WEEKS: Record<string, number> = {
  这: 0,
  這: 0,
  本: 0,
  下: 1,
  下下: 2,
  上: -1,
  今週: 0,
  来週: 1,
  來週: 1,
  再来週: 2,
  先週: -1,
}
const NEXT_WEEK = new RegExp(`^(?:下${GE}(?:周|週|星期|礼拜|禮拜)|来週)$`)

const DAYS = new RegExp(`^${N}(?:天|日)(?:之|以)?(后|後|前)$`)
const WEEKS_AWAY = new RegExp(
  `^${N}${GE}(?:周|週间|週間|週|星期|礼拜|禮拜)(?:之|以)?(后|後|前)$`
)
const MONTHS_AWAY = new RegExp(
  `^${N}(?:个|個|か|ヶ|ケ|カ|箇)月(?:之|以)?(?:后|後)$`
)

const MONTH_END = new RegExp(
  `^(?:(?:本|这|這|今)${GE})?(?:月底|月末)$|^(?:下${GE}|来|來)(月底|月末)$`
)
const YEAR_END = /^(?:今年)?年?(?:年底|年末)$/

// 2027年1月15日, 1月15号; with its weekday, as this app writes it.
const DATE = new RegExp(
  `^(?:(\\d{4})年)?${N}月${N}(?:日|号|號)(?: ?(?:周|週|星期)[${WEEK_DAYS}天]| ?\\([${YOBI}]\\))?$`
)
const NTH = new RegExp(`^${N}(?:日|号|號)$`)

/** `text` as `plain` gives it. */
export function hanDay(text: string): Said | null {
  for (const [word, days] of AWAY)
    if (word.test(text)) return { kind: 'away', days }

  const zh = ZH_WEEKDAY.exec(text)
  const ja = JA_WEEKDAY.exec(text)
  const [, which, name = ''] = zh ?? ja ?? []
  if (name)
    return {
      kind: 'weekday',
      day: (zh ? WEEK_DAYS : YOBI).indexOf(name.replace('天', '日')),
      week: which === undefined ? undefined : WEEKS[which],
    }
  if (NEXT_WEEK.test(text)) return { kind: 'week', week: 1 }

  for (const [away, length] of [
    [DAYS, 1],
    [WEEKS_AWAY, 7],
  ] as const) {
    const [, count, side] = away.exec(text) ?? []
    if (!count) continue
    const days = hanNumber(count) * length
    return { kind: 'away', days: side === '前' ? -days : days }
  }
  const months = MONTHS_AWAY.exec(text)?.[1]
  if (months) return { kind: 'months', count: hanNumber(months) }

  const monthEnd = MONTH_END.exec(text)
  if (monthEnd) return { kind: 'monthEnd', month: monthEnd[1] ? 1 : 0 }
  if (YEAR_END.test(text)) return { kind: 'yearEnd' }

  const [, year, month, day] = DATE.exec(text) ?? []
  if (month && day)
    return {
      kind: 'date',
      month: hanNumber(month) - 1,
      day: hanNumber(day),
      year: year === undefined ? undefined : Number(year),
    }
  const nth = NTH.exec(text)?.[1]
  return nth ? { kind: 'nth', day: hanNumber(nth) } : null
}
