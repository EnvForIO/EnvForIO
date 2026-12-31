/**
 * Reading a day and an estimate off the end of a typed task, for the add
 * fields: "send draft due fri", "call Ann tomorrow", "plot figures 2h jan 15",
 * "交报告 周五前", "明天 画图 2小时". The field shows what was read as chips. A
 * time at the start ("14:00 seminar") is read in Rust, when the task is added.
 *
 * Notable rules (Chinese and Japanese have more, see `read-han-title.ts`):
 * - only at the very end, and never the whole title
 * - not after a word that makes it part of the sentence ("slides for
 *   tomorrow", "every fri", "by the sun"): then the title stays as it is
 * - a weekday is the next one after today
 */
import { MONTHS, NTH, readDay, WEEKDAYS } from '@/lib/read-day'
import {
  endsWithDue,
  HAN_BOUND,
  hanEstimateAtEnd,
  takeHanDay,
} from './read-han-title'

export interface ReadTitle {
  title: string
  doOn: string | null // 'YYYY-MM-DD'
  due: string | null
  estimate: string | null // as typed, "1h30m"
  /** What was taken off the title, as typed. */
  day: string | null
}

const DAY = new RegExp(
  `^(.*?\\S)\\s+((?:(due|by|on)\\s+)?(today|tomorrow|${WEEKDAYS}|(?:${MONTHS})\\s+\\d{1,2}${NTH}|\\d{1,2}${NTH}\\s+(?:${MONTHS})))$`,
  'i'
)
const ESTIMATE = /^(.*\S)\s+(\d{1,3}(?:\.\d+)?h|\d{1,2}h\d{1,2}m|\d{1,2}m)$/i
// After one of these the day or the time is part of what the title says.
const BOUND =
  /(?:^|\s)(?:for|of|since|until|till|before|after|from|to|the|a|an|this|last|next|every|each|per|vs|and|or|than|in|with|at|about|over|within|between|is|was|not|black|good|due|by|on|[-–&+/,:])$/i

interface Options {
  /** What the user put back into the title, as typed. */
  keep?: readonly string[]
  /** Off where the estimate has a field of its own that is filled in. */
  estimates?: boolean
}

export function readTitle(
  text: string,
  today: string | undefined, // undefined = not known yet: read nothing
  { keep = [], estimates = true }: Options = {}
): ReadTitle {
  const read: ReadTitle = {
    title: text.trim(),
    doOn: null,
    due: null,
    estimate: null,
    day: null,
  }
  if (today === undefined) return read
  const isBound = (before: string) =>
    BOUND.test(before) || HAN_BOUND.test(before)
  // Twice, as they come in either order.
  for (let i = 0; i < 2; i++) {
    const [, before = '', day = '', word, words = ''] =
      DAY.exec(read.title) ?? []
    // "a paper by Sun": more likely a name than a day.
    const name = words === 'Sun' && word?.toLowerCase() !== 'due'
    if (day && !read.day && !keep.includes(day) && !isBound(before) && !name) {
      const date = readDay(words, today)
      if (date !== null) {
        const due = word !== undefined && word.toLowerCase() !== 'on'
        read[due ? 'due' : 'doOn'] = date
        read.day = day
        read.title = before
      }
    }
    const han = read.day ? null : takeHanDay(read.title, today)
    if (han && !keep.includes(han.day) && !BOUND.test(han.before)) {
      read[han.isDue ? 'due' : 'doOn'] = han.date
      read.day = han.day
      read.title = han.title
    }
    const [, rest = '', estimate = ''] =
      ESTIMATE.exec(read.title) ?? hanEstimateAtEnd(read.title) ?? []
    if (
      estimates &&
      estimate &&
      !read.estimate &&
      !keep.includes(estimate) &&
      (!isBound(rest) || endsWithDue(rest, today))
    ) {
      read.estimate = estimate
      read.title = rest
    }
  }
  return read
}
