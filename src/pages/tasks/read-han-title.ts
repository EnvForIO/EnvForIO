/**
 * A day or an estimate in a Chinese or Japanese title. These languages put no
 * spaces between words, so "整理周五组会记录" and "明日香の論文を読む" have a day in
 * them that is none. The rule is therefore strict:
 *
 * - it has to stand apart, behind a space or "，" at the end ("交报告 周五前"),
 *   or before one at the start, where these languages put it ("明天 开会",
 *   "明日 論文を読む"). "明天开会" stays as it is
 * - at the start it can have its time with it: "明天下午3点 组会"
 * - what stands apart has to be the day and nothing else, and not belong to
 *   the word beside it: "每 周五", "明日 の準備", "周四 和 周五 开会"
 * - "15号", "3日" and "下周" are for date fields only, and at the start "月底"
 *   and "年末" too: "样品 3号", "合宿 3日", "年末 調整"
 */
import i18n from '@/i18n/config'
import { readClock } from '@/lib/read-clock'
import { readDay } from '@/lib/read-day'
import { hanDay } from '@/lib/read-day/han'
import { plain } from '@/lib/read-day/said'
import { readMinutes } from '@/lib/read-minutes'

/** After one of these it is part of what the title says, not a plan. */
export const HAN_BOUND =
  /(?:[到至从從自在每和与與跟及或是给給为為比对對于於把被向由离離距的地得之以不非第]|直到|截至|除了|过了|過了|[はがをにでとのもやへ]|から|まで|より|または|毎週?|毎月|次の|[、・/:：（(「『《“‘"'～~\-–])$/
const ESTIMATE_BOUND =
  /(?:[约約共需要用花了]|大约|大約|超过|超過|至少|最多|以上|不到|每天|每次|每周|每週|毎日|毎回)$/
/** What a day at the start does not stand before. */
const HAN_JOINED =
  /^(?:[的之、・～~\-–]|[のはがをにでともやへ](?![\u3041-\u309f])|から|まで|より|(?:[和与與跟及或到至]|とか?)\s+)/

const DUE_BEFORE =
  '(?:截止到?|截至|最晚|最迟|最遲|締切|締め切り|〆切|期限|due|by)'
const DUE_AFTER = /(?:之前|以前|前|截止|まで(?:に)?|締切|締め切り|〆切|期限)$/
const GAP = '(?:\\s+|\\s*，\\s*)'
const AT_END = new RegExp(
  `^(.*?\\S)${GAP}((?:(${DUE_BEFORE})[\\s:：]*)?([^\\s，]+))$`,
  'i'
)
const AT_START = new RegExp(`^([^\\s，]+)${GAP}(\\S.*)$`)

export interface HanDay {
  title: string // without the day
  before: string // the words before it
  day: string // as typed
  date: string
  isDue: boolean
}

/** A day that a title may name, with "前" or "まで" for until then. */
function dayIn(
  word: string,
  today: string,
  isStart: boolean
): { date: string; isDue: boolean } | null {
  const text = plain(word)
  const isDue = DUE_AFTER.test(text) && hanDay(text) === null // not "3天前"
  const day = isDue ? text.replace(DUE_AFTER, '') : text
  const said = hanDay(day)
  if (said === null || said.kind === 'nth' || said.kind === 'week') return null
  if (isStart && /End$/.test(said.kind) && !isDue) return null
  const date = readDay(day, today)
  return date === null ? null : { date, isDue }
}

/** "明天下午3点" as its day and its time. */
function splitClock(word: string): [string, string] | null {
  for (let i = 2; i < word.length - 1; i++)
    if (hanDay(plain(word.slice(0, i))) && readClock(word.slice(i)))
      return [word.slice(0, i), word.slice(i)]
  return null
}

export function takeHanDay(title: string, today: string): HanDay | null {
  const [, before = '', day = '', due, word = ''] = AT_END.exec(title) ?? []
  const last =
    word === '' || HAN_BOUND.test(before) ? null : dayIn(word, today, false)
  if (last)
    return {
      title: before,
      before,
      day,
      date: last.date,
      isDue: last.isDue || due !== undefined,
    }

  const [, start = '', rest = ''] = AT_START.exec(title) ?? []
  if (!start || HAN_JOINED.test(rest)) return null
  const [first, time] = splitClock(start) ?? [start, '']
  const read = dayIn(first, today, true)
  return (
    read && {
      title: time ? `${time} ${rest}` : rest,
      before: '',
      day: first,
      ...read,
    }
  )
}

/** Whether it ends with a day until when, as "論文を読む 金曜まで" does: the
 *  "まで" is the day's and does not bind what comes after it. */
export const endsWithDue = (title: string, today: string): boolean => {
  const han = takeHanDay(title, today)
  return han !== null && han.isDue && title.endsWith(han.day)
}

/** Like the match of ESTIMATE in `read-title.ts`: the rest and the estimate. */
export function hanEstimateAtEnd(
  title: string
): [string, string, string] | null {
  const [, rest = '', word = ''] = /^(.*\S)\s+(\S+)$/.exec(title) ?? []
  const text = plain(word)
  if (!/[时時间間钟頭头分鐘]$|半$/.test(text) || ESTIMATE_BOUND.test(rest))
    return null
  // "考试 30分" are points in Chinese, "論文 30分" is half an hour in Japanese.
  if (/^[^时時间間]*分$/.test(text) && i18n.language !== 'ja') return null
  return readMinutes(text) === null ? null : [title, rest, word]
}
