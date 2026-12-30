/**
 * The dates of submissions as marks on a calendar's day: until when to reply,
 * revise or send the final version, the open dates the user added, when
 * reviews come out and when decisions do. They are no tasks.
 *
 * Notable rules:
 * - a deadline at night stands on the day before, which is when to finish,
 *   and then its text says the hour
 * - when its own open task is on the day to finish, that says it there, and
 *   the mark of a deadline at night is on the day it ends, with its hour. One
 *   that ends on the same day has no mark: its task has the hour (`hourOn`)
 * - what it is comes before the venue: a narrow day cuts off the end
 * - a planned date that is still to come goes when the thing itself came
 *   earlier; one that is over stays
 * - decisions "from Dec 21 to 22" stand on both days, of a longer range only
 *   on the first and the last
 */
import { inRow } from '@/i18n/words'
import type { TFunction } from 'i18next'
import { addDays, clock, dayRange, shortDay } from '@/lib/day-label'
import type { Submission, SubmissionStage, Task } from '@/lib/tauri-bindings'
import { dueMark, type DueMark } from '@/pages/calendar/due'
import { daysTo, formatDate, parseDate } from '@/pages/tasks/dates'
import {
  dueItems,
  isCoauthors,
  isLate,
  itemName,
  withWhen,
  type DueItem,
} from './due-items'

export interface DayMark {
  key: string
  id: number // the submission's
  time: string // "19:59"; "" when the text says it, or none is known
  text: string
  tip: string
  tone: DueMark
}

const BEFORE_REVIEWS: SubmissionStage[] = [
  'Submitted',
  'WithEditor',
  'InReview',
]
const LONG = 7 // days, of a range

/** "Tue 04:00", whatever day it is now. */
const dayAndHour = (at: number) => {
  const day = new Date(at)
  return `${shortDay(day, addDays(day, -2))} ${clock(at)}` // two days on: its weekday
}

/** What the venue asks for now, of the submission a task is of. */
const askedBy = (all: Submission[], taskId: number): DueItem | undefined =>
  all
    .filter(s => s.taskId === taskId)
    .flatMap(dueItems)
    .find(item => item.own === null)

/** "Rebuttal due Tue 04:00", for the task that stands for it. */
export function deadlineText(
  all: Submission[],
  taskId: number,
  t: TFunction
): string | null {
  const item = askedBy(all, taskId)
  return item && item.dueAt !== null
    ? withWhen(item, dayAndHour(item.dueAt), t)
    : null
}

/** "19:59" for the task that stands for a deadline ending on this day. */
export function hourOn(
  all: Submission[],
  taskId: number,
  date: string
): string | null {
  const item = askedBy(all, taskId)
  if (!item || item.dueAt === null || item.finishOn !== date) return null
  return formatDate(new Date(item.dueAt)) === date ? clock(item.dueAt) : null
}

/** What of the decision is on a day: one of a range, its first or its last. */
function decisionOn(s: Submission, date: string) {
  const { decisionFrom: from } = s
  if (from === null) return null
  const to = s.decisionTo ?? from
  if (date < from || date > to) return null
  if (daysTo(to, from) < LONG) return 'decision'
  return date === from ? 'decisionFrom' : date === to ? 'decisionTo' : null
}

export interface Around {
  tasksOn: (date: string) => Task[]
  from: string // the first day in sight; tasks before it are not known
  today: string
  now: number // Unix ms
  t: TFunction
}

export function marksOn(
  all: Submission[],
  date: string,
  { tasksOn, from, today, now, t }: Around
): DayMark[] {
  /** Two papers at one venue are told apart by their titles. */
  const nameOf = (s: Submission) =>
    all.some(o => o.id !== s.id && o.venue === s.venue && o.counts)
      ? inRow(s.venue, s.title)
      : s.venue
  const marks = all.flatMap(s => {
    const mark = (what: string, more: Partial<DayMark> = {}): DayMark => {
      const said = t(`submissions.around.mark.${what}`)
      return {
        key: `${s.id} ${what}`,
        id: s.id,
        time: '',
        text: inRow(said, nameOf(s)),
        tip: [inRow(said, s.venue), s.title].join('\n'),
        tone: 'later',
        ...more,
      }
    }
    const isStillAhead = (isAwaited: boolean) => isAwaited || date <= today
    const found: DayMark[] = []

    for (const item of dueItems(s)) {
      const { dueAt, finishOn: finish } = item
      if (finish === null) continue
      const end = dueAt === null ? finish : formatDate(new Date(dueAt))
      const isNight = end !== finish
      const isTask =
        item.own === null &&
        tasksOn(finish).some(
          task => task.id === s.taskId && task.doneAt === null
        )
      // Where it stands: null when the task says all of it.
      const isSeen = !isTask && finish >= from
      const day = isSeen ? finish : isNight ? end : null
      if (day !== date) continue
      const name = itemName(item, t)
      const by = dueAt === null ? name : withWhen(item, dayAndHour(dueAt), t)
      const saysHour = isNight && isSeen
      found.push({
        key: item.key,
        id: s.id,
        time: dueAt === null || saysHour ? '' : clock(dueAt),
        text: inRow(saysHour ? by : name, nameOf(s)),
        tip: [
          inRow(by, s.venue),
          s.title,
          isCoauthors(item) && t('submissions.around.coauthor'),
        ]
          .filter(Boolean)
          .join('\n'),
        tone: isCoauthors(item)
          ? 'later'
          : isLate(item, today, now)
            ? 'late'
            : dueMark({ dueDate: finish, doneAt: null }, today),
      })
    }
    if (
      s.reviewsOn === date &&
      isStillAhead(s.outcome === null && BEFORE_REVIEWS.includes(s.stage))
    )
      found.push(mark('reviews'))
    const decision = decisionOn(s, date)
    if (decision && isStillAhead(s.outcome === null)) {
      const plain = mark(decision)
      const range =
        s.decisionFrom &&
        s.decisionTo &&
        s.decisionTo !== s.decisionFrom &&
        dayRange(
          parseDate(s.decisionFrom),
          parseDate(s.decisionTo),
          parseDate(today)
        )
      found.push(
        range ? { ...plain, tip: [plain.tip, range].join('\n') } : plain
      )
    }
    return found
  })
  // Deadlines first: of a full day the last ones go behind "+3 more".
  const RANK: Record<DueMark, number> = { late: 0, soon: 1, later: 2 }
  return marks.sort((a, b) => RANK[a.tone] - RANK[b.tone])
}
