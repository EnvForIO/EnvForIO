/**
 * What the bar of a paper names, the next one first: what the venue asked
 * for and the user's own date that is near, each with its own buttons.
 *
 * Notable rules:
 * - a date of the user's own weeks ahead stands among the dates alone; it is
 *   here too when it comes before something that is, so that the first row is
 *   what the list names, and of an accepted paper, where it is all that is
 *   left to do
 * - a rebuttal or a response letter the user has a date for is always here,
 *   also when nobody noted that the venue asked for it: it can be sent
 */
import type { TFunction } from 'i18next'
import type { Submission, SubmissionDate } from '@/lib/tauri-bindings'
import { comingDates, nextDate, nextText, type Next } from '../words'

export interface Thing {
  next: Next
  own: SubmissionDate | null // null: what the venue asked for
}

export function thingsOf(s: Submission, today: string, t: TFunction): Thing[] {
  const thing = (of: Submission, own: SubmissionDate | null): Thing[] => {
    const next = nextText(of, today, t)
    return next ? [{ next, own }] : []
  }
  const coming = comingDates(s)
  const ofOwn = (date: SubmissionDate | undefined) =>
    date ? thing({ ...s, needs: null, dates: [date] }, date) : []
  const [first] = ofOwn(coming[0])

  if (s.needs !== null) {
    const needed = thing({ ...s, dates: [] }, null)
    // The list and My Day name what comes first, near or not: so does this.
    if (first && nextDate(s)?.own) return [first, ...needed]
    return [...needed, ...(first?.next.urgency ? [first] : [])]
  }
  const letter = coming.find(
    ({ kind }) => s.outcome === null && (kind === 'Reply' || kind === 'Revise')
  )
  const isShown =
    first && (letter || first.next.urgency || s.outcome === 'Accepted')
  return [
    ...(isShown ? [first] : []),
    ...(isShown && letter === first.own ? [] : ofOwn(letter)),
  ]
}
