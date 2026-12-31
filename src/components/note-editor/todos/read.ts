/**
 * What the line of a to-do says: its words, and the day at their end. A day
 * written out, `2027-01-02` or `due 2027-01-02`, is one for My Day; Rust reads
 * it by the same rules (`domain/notes/todos.rs`, `todo_cases.json`). A day in
 * words ("fri", "周五前") is only offered, read as the one of a task is
 * (`read-title.ts`): next week the same word is another day.
 */
import type { EditorState, Line } from '@codemirror/state'
import { treeAt } from '../markdown/reading'
import { readTitle } from '@/pages/tasks/read-title'

const LINE = /^([\s>]*(?:(?:[-*+]|\d{1,9}[.)])\s+)+\[([ xX])\]\s+)(.*)$/
/** What Obsidian's Tasks writes before a day: it belongs to that. */
const SIGN = '(?:📅|📆|🗓|⏳|⌛|🛫|✅|➕|❌)\\u{fe0f}?'
const DAY = new RegExp(
  String.raw`^(.*?\S)\s+(?:(due)\s+)?(?:${SIGN}\s+)?(\d{4})-(\d{2})-(\d{2})$`,
  'iu'
)
const ONLY_SIGN = new RegExp(`^(?:due|${SIGN})$`, 'iu')

export interface TodoDay {
  date: string // 'YYYY-MM-DD'
  isDue: boolean
  /** Where the words before it end, and where it starts and ends. */
  title: number
  from: number
  to: number
}

export interface DayInWords extends TodoDay {
  said: string // as typed, with its "due" or "前"
}

export interface TodoLine {
  isDone: boolean
  /** Where the words start and end, from the start of the line. */
  from: number
  to: number
  words: string
}

export function todoIn(text: string): TodoLine | null {
  const [, before, sign, rest] = LINE.exec(text) ?? []
  if (before === undefined || rest === undefined) return null
  const words = rest.trimEnd()
  const from = before.length
  return { isDone: sign !== ' ', from, to: from + words.length, words }
}

/** The same, unless it stands in code or in a comment, or nobody knows yet. */
export function todoOn(state: EditorState, line: Line): TodoLine | null {
  const todo = todoIn(line.text)
  if (!todo) return null
  const at = line.from + line.text.indexOf('[') + 1
  const node = treeAt(state, line.to)?.resolveInner(at, 1)
  return node?.name === 'TaskMarker' ? todo : null
}

function isDay(year: number, month: number, day: number): boolean {
  const date = new Date(year, month - 1, day)
  const isKnown = year >= 2000 && year <= 2100
  return isKnown && date.getMonth() === month - 1 && date.getDate() === day
}

/** The day that is written out, by its place in `words`. */
export function dayIn(words: string): TodoDay | null {
  const [, title, due, year = '', month = '', day = ''] = DAY.exec(words) ?? []
  if (title === undefined || ONLY_SIGN.test(title)) return null
  if (!isDay(Number(year), Number(month), Number(day))) return null
  const date = `${year}-${month}-${day}`
  const to = words.length
  return {
    date,
    isDue: due !== undefined,
    title: title.length,
    from: to - date.length,
    to,
  }
}

/** A day in words at the very end. None before `today` is known. */
export function dayInWords(
  words: string,
  today: string | undefined
): DayInWords | null {
  if (!today || dayIn(words)) return null
  const read = readTitle(words, today, { estimates: false })
  const date = read.due ?? read.doOn
  if (read.day === null || date === null || read.title === '') return null
  // Tasks also take one from the start: "明天 开会". Here the line would have
  // to be turned around.
  if (!words.endsWith(read.day) || !words.startsWith(read.title)) return null
  return {
    date,
    isDue: read.due !== null,
    title: read.title.length,
    from: words.length - read.day.length,
    to: words.length,
    said: read.day,
  }
}

/** How a day is written after the words of a to-do. */
export const written = (date: string, isDue: boolean) =>
  ` ${isDue ? 'due ' : ''}${date}`
