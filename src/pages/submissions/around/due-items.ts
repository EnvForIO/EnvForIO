/**
 * What is due of a paper, one by one: what the venue asks for now, and the
 * open dates the user added, for as many as there are. The calendar, My Day,
 * the overview and the search take them from here, so they agree.
 */
import { startSmall } from '@/i18n/words'
import type { TFunction } from 'i18next'
import type { Submission, SubmissionDate } from '@/lib/tauri-bindings'
import { formatDate } from '@/pages/tasks/dates'
import { calledOf, type Called, openDates } from '../dates'
import { nextText, type Next } from '../words'

/** What a coauthor does is what the venue asks for now; the user's own dates
 *  stay the user's, as in the list. */
export const isCoauthors = ({ own, submission }: DueItem): boolean =>
  own === null && submission.withCoauthor

export interface DueItem {
  key: string
  submission: Submission
  own: SubmissionDate | null // null: what the venue asks for now
  /** The day to finish on; null while nobody has said until when. */
  finishOn: string | null
  /** The hour, when it is known. */
  dueAt: number | null
}

/** Those of one paper. What to do after a rejection has no date and is not
 *  among them. */
export function dueItems(s: Submission): DueItem[] {
  const asked: DueItem[] =
    s.needs === null || s.needs === 'ChooseNext'
      ? []
      : [
          {
            key: `${s.id} ${s.needs}`,
            submission: s,
            own: null,
            finishOn:
              s.dueAt === null
                ? null
                : (s.finishOn ?? formatDate(new Date(s.dueAt))),
            dueAt: s.dueAt,
          },
        ]
  const own = openDates(s).map(date => ({
    key: `${s.id} date ${date.id}`,
    submission: s,
    own: date,
    finishOn: date.finishOn,
    dueAt: date.dueAt,
  }))
  return [...asked, ...own]
}

/** Without an hour it is late once the day is over. */
export const isLate = (
  { dueAt, finishOn }: DueItem,
  today: string,
  now: number
): boolean =>
  dueAt === null ? finishOn !== null && finishOn < today : dueAt < now

const NOTHING: Called = { name: '', bare: '', saysDue: false }

export function itemCalled(
  { own, submission: s }: DueItem,
  t: TFunction
): Called {
  if (own) return calledOf(own, s.kind, t)
  return s.needs === null || s.needs === 'ChooseNext'
    ? NOTHING
    : calledOf({ kind: s.needs, name: '' }, s.kind, t)
}

/** "Rebuttal due", "Copyright form" */
export const itemName = (item: DueItem, t: TFunction): string =>
  itemCalled(item, t).name

/** "Rebuttal due Tue 04:00", "Copyright form, Tue 04:00". Not "by": it may be
 *  a talk. */
export function withWhen(item: DueItem, when: string, t: TFunction): string {
  const { name, saysDue } = itemCalled(item, t)
  return t(`submissions.around.${saysDue ? 'dueWhen' : 'by'}`, {
    what: name,
    when,
  })
}

/** "Rebuttal due Tue 04:00, finish Mon", in the words of the list. Who does it is
 *  not said. */
export function itemWords(item: DueItem, today: string, t: TFunction): Next {
  const { own, submission } = item
  // Of this one alone, whatever else is due sooner.
  const alone: Submission = own
    ? { ...submission, needs: null, dueAt: null, finishOn: null, dates: [own] }
    : { ...submission, dates: [] }
  return (
    nextText({ ...alone, withCoauthor: false }, today, t) ?? {
      text: itemName(item, t),
      urgency: null,
    }
  )
}

/** "AAMAS 2027: rebuttal due Tue 04:00, finish Mon" */
export function itemText(item: DueItem, today: string, t: TFunction): Next {
  const { text, urgency } = itemWords(item, today, t)
  const { venue } = item.submission
  return {
    text: t('submissions.around.turn', { venue, what: startSmall(text) }),
    urgency,
  }
}
