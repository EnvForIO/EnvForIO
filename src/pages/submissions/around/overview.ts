/** The deadlines of submissions among those of the research overview. What the
 *  user has to do without a date comes right after what is late: it is the
 *  easiest to miss. */
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { useSubmissions } from '@/api/submissions'
import type { Deadline, Submission } from '@/lib/tauri-bindings'
import {
  daysTo,
  dateInText,
  formatDate,
  fullDate,
  shortDate,
} from '@/pages/tasks/dates'
import { clock } from '@/lib/day-label'
import {
  bareName,
  dueItems,
  isCoauthors,
  isLate,
  type DueItem,
} from './due-items'
import { isSentFor, lacksDate } from './turn'

/** The deadline itself, at the end of the row. */
export interface DueLabel {
  text: string // "Thu 04:00", "Jan 7"
  tip: string
  tone: 'late' | 'soon' | null
}

/** Rust's, or a submission's: its id is that one's. `date` is the day the
 *  deadline ends, `due` what the row says of it; null while nobody has said
 *  it. */
export type AnyDeadline =
  | Deadline
  | (Omit<Deadline, 'kind' | 'date' | 'daysLeft'> & {
      kind: 'Submission'
      key: string // a paper can have several
      date: string | null
      due: DueLabel | null
      note: string // "finish tomorrow", "with a coauthor"
    })

const SOON = 7 // days

/** The day the deadline ends, which at night is not the one to finish on. */
const endOf = ({ own, dueAt, finishOn }: DueItem): string | null =>
  dueAt === null ? (own?.day ?? finishOn) : formatDate(new Date(dueAt))

function dueLabel(
  item: DueItem,
  day: string,
  today: string,
  t: TFunction
): DueLabel {
  const { dueAt } = item
  const finish = item.finishOn ?? day
  const away = daysTo(day, today)
  // Far off the hour does not matter, unless it takes a day away.
  const hour =
    dueAt !== null && (Math.abs(away) <= SOON || finish !== day)
      ? clock(dueAt)
      : null
  const left = away > 1 && t('research.daysLeft', { count: away })
  return {
    text: [shortDate(day, today), hour].filter(Boolean).join(' '),
    tip: [fullDate(day), dueAt !== null && clock(dueAt), left]
      .filter(Boolean)
      .join(', '),
    tone: isLate(item, today, Date.now())
      ? 'late'
      : daysTo(finish, today) <= SOON && !isCoauthors(item)
        ? 'soon'
        : null,
  }
}

export function withSubmissions(
  deadlines: Deadline[],
  all: Submission[],
  today: string,
  t: TFunction
): AnyDeadline[] {
  const own = all.flatMap(dueItems).flatMap(item => {
    const { submission: s, finishOn } = item
    const date = endOf(item)
    if (date === null && !lacksDate(item)) return []
    const isEarlier =
      finishOn !== null && finishOn !== date && finishOn >= today
    return {
      kind: 'Submission' as const,
      id: s.id,
      key: item.key,
      title: `${bareName(item, t)}, ${s.venue}`,
      detail: s.title,
      note: [
        isCoauthors(item) && t('submissions.around.withCoauthor'),
        isEarlier &&
          t('submissions.around.finish', { day: dateInText(finishOn, today) }),
      ]
        .filter(Boolean)
        .join(', '),
      date,
      due: date === null ? null : dueLabel(item, date, today, t),
      at: item.dueAt ?? Infinity, // of one day the one with an hour first
      isReply: s.needs === 'Reply',
    }
  })
  // An idea's deadline is not late once its paper was sent for it. Rust has
  // left out those of projects.
  const isMet = (d: Deadline) =>
    d.kind === 'Idea' &&
    d.daysLeft < 0 &&
    all.some(s => s.idea?.id === d.id && isSentFor(s, d.date))
  // A reply before a revision or a final version: its time is short.
  const undated = own
    .filter(d => d.date === null)
    .sort((a, b) => Number(b.isReply) - Number(a.isReply))
  const dated = [
    ...deadlines.filter(d => !isMet(d)),
    ...own.filter(d => d.date !== null),
  ].sort(
    (a, b) =>
      (a.date ?? '').localeCompare(b.date ?? '') ||
      Number('at' in b && b.at < Infinity) -
        Number('at' in a && a.at < Infinity) ||
      ('at' in a && 'at' in b && a.at < b.at ? -1 : 0)
  )
  const isOver = (d: AnyDeadline) =>
    d.kind === 'Submission' ? d.due?.tone === 'late' : d.daysLeft < 0
  return [...dated.filter(isOver), ...undated, ...dated.filter(d => !isOver(d))]
}

export function useWithSubmissions(
  deadlines: Deadline[] | undefined,
  today: string | undefined
): AnyDeadline[] {
  const { t } = useTranslation()
  const { data: all = [] } = useSubmissions()
  if (!deadlines || !today) return deadlines ?? []
  return withSubmissions(deadlines, all, today, t)
}
