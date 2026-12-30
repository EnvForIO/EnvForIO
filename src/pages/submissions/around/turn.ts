/**
 * Which papers the rest of the app speaks of, and where they are. What is due
 * of them is in `due-items.ts`.
 */
import { inRow, startSmall } from '@/i18n/words'
import type { TFunction } from 'i18next'
import type { Submission } from '@/lib/tauri-bindings'
import { daysTo } from '@/pages/tasks/dates'
import { statusText } from '../words'
import { dueItems, isLate, type DueItem } from './due-items'

/** "AAMAS 2027, reviews out" */
export const whereText = (s: Submission, today: string, t: TFunction) =>
  inRow(s.venue, startSmall(statusText(s, today, t)))

/** The user has to do it, and nobody has said until when. */
export const lacksDate = ({ submission, finishOn }: DueItem): boolean =>
  finishOn === null && submission.isMyTurn

const NEAR = 7 // days

/**
 * What My Day names, the first first: what is to finish today or tomorrow,
 * what is late, what nobody has said the date of, then the rest of the week.
 * One that is late already must not hide one that can still be met. Each is
 * of a paper that the list has under "Needs you" (`isYourTurn`).
 */
export function toDo(all: Submission[], today: string, now: number) {
  const rankOf = (item: DueItem): number | null => {
    const { submission: s, finishOn } = item
    if (item.own === null && !s.isMyTurn) return null
    if (finishOn === null)
      return lacksDate(item) ? (s.needs === 'Reply' ? 2 : 3) : null
    if (isLate(item, today, now)) return 1
    const days = daysTo(finishOn, today)
    return days <= 1 ? 0 : days <= NEAR ? 4 : null
  }
  return all
    .flatMap(dueItems)
    .flatMap(item => {
      const rank = rankOf(item)
      return rank === null ? [] : [{ item, rank }]
    })
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        (a.item.finishOn ?? '').localeCompare(b.item.finishOn ?? '') ||
        // With an hour before those that have the whole day.
        (a.item.dueAt ?? Infinity) - (b.item.dueAt ?? Infinity) ||
        0
    )
    .map(({ item }) => item)
}

const ROUND = 30 // days from sending to its deadline, as in Rust (SENT_PROJECTS)

/** Whether it was sent for this deadline; a later one is for new work, and
 *  so is one after the venue had said no. */
export const isSentFor = (s: Submission, deadline: string): boolean =>
  daysTo(deadline, s.submittedOn) <= ROUND &&
  !(
    (s.outcome === 'Rejected' || s.outcome === 'Withdrawn') &&
    s.stageSince < deadline
  )

/** Where a paper is now, of an idea or a project: not what was sent on
 *  since; those that count first, then the last sent. */
export function currentOf(
  all: Submission[],
  isIts: (s: Submission) => boolean
): Submission[] {
  return all
    .filter(s => isIts(s) && s.next === null)
    .sort(
      (a, b) =>
        Number(b.counts) - Number(a.counts) ||
        b.submittedOn.localeCompare(a.submittedOn)
    )
}
