/**
 * The way of a submission as one line in true order: what has been, by round
 * of revision, and what can still come. What has been is the steps the user
 * noted and their own dates that are done; what is to come is always there,
 * also while nobody has said when, because a date that is not seen is not
 * missed.
 *
 * Notable rules:
 * - a round ends when its revision is sent, so what was asked for is in the
 *   round it was asked in, with the day it was due and the day it was sent
 * - what a paper went through before it was entered is not known: a paper
 *   entered in R2 begins with the day it was submitted, then R2
 * - the steps stand in the order they were noted in, whatever their days: a
 *   day can be corrected later
 * - a planned date and the step that sent it are one thing: the step's row,
 *   with the day the date was due
 * - a date of the user's own from before it was sent stands before that
 * - when something was due is told by the step that asked for it, which Rust
 *   keeps up to date; a change of the date (`DueAt`) is only history
 * - what a journal asks for is there from the first day as with a conference:
 *   that a revision will have a date is no news to its author
 * - an open row without a date stands where such a thing usually comes
 */
import type {
  Need,
  Submission,
  SubmissionDate,
  SubmissionDateKind,
  SubmissionEvent,
} from '@/lib/tauri-bindings'
import { formatDate, parseDate } from '@/lib/day-label'
import { isMoot } from '../dates'

export type Asked = Exclude<SubmissionDateKind, 'Other'>

/** Something that has been. */
export type PastRow =
  | { is: 'submitted'; day: string }
  /** Reviews out, or what the venue decided. */
  | { is: 'news'; day: string; event: SubmissionEvent }
  /** What was asked for and sent. */
  | {
      is: 'sent'
      day: string
      event: SubmissionEvent
      what: Asked
      dueAt: number | null
      planned: SubmissionDate | null // the user's own date that it sent
    }
  | { is: 'own'; day: string; date: SubmissionDate }

/** Something to come; day null: not known yet. */
export type OpenRow =
  | { is: 'reviews'; day: string | null }
  | { is: 'decision'; day: string | null }
  | { is: 'needed'; day: string | null; what: Asked }
  | {
      is: 'asked'
      day: string | null
      what: Asked
      date: SubmissionDate | null
    }
  | { is: 'own'; day: string; date: SubmissionDate }

export interface PastRound {
  round: number // 0: as it was first sent
  rows: PastRow[]
}

export interface Timeline {
  rounds: PastRound[] // the last is the one it is in
  open: OpenRow[]
}

/** 'YYYY-MM-DD HH:MM', in the time of this PC; null when it is none. */
export function momentIn(detail: string): number | null {
  const [, day, hours, minutes] =
    /^(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2})$/.exec(detail) ?? []
  if (day === undefined) return null
  return parseDate(day).setHours(Number(hours), Number(minutes))
}

const NEWS = [
  'ReviewsOut',
  'RevisionAsked',
  'Accepted',
  'Rejected',
  'Withdrawn',
]
export const ASKS: Record<string, Asked> = {
  ReviewsOut: 'Reply',
  RevisionAsked: 'Revise',
  Accepted: 'SendFinal',
}
export const SENT: Record<string, Asked> = {
  ReplySent: 'Reply',
  RevisionSent: 'Revise',
  FinalSent: 'SendFinal',
}
/** The step that sends what is asked for. */
export const SENT_BY = {
  Reply: 'ReplySent',
  Revise: 'RevisionSent',
  SendFinal: 'FinalSent',
} as const

const NO_PLACE = [
  'NoChange',
  'DueAt',
  'WroteToEditor',
  'Coauthor',
  'ScoreChanged',
]

/** The day of the last step that has a place in the order of things: nothing
 *  is noted before it. */
export const lastStepDay = (events: SubmissionEvent[]): string =>
  events
    .filter(({ what }) => !NO_PLACE.includes(what))
    .reduce((last, { date }) => (date > last ? date : last), '')

// ---------------------------------------------------------------------------
// What has been

const endsRound = (row: PastRow): boolean =>
  (row.is === 'sent' && row.what === 'Revise') ||
  // One that a decision ended is no version that was sent.
  (row.is === 'own' && row.date.kind === 'Revise' && row.date.sentBy === null)

function pastRows(s: Submission, events: SubmissionEvent[]): PastRow[] {
  const rows: PastRow[] = []
  let asked: { what: Asked; dueAt: number | null } | null = null
  // Several once a step between them was deleted: the latest it answered.
  const plannedFor = (event: SubmissionEvent) =>
    s.dates
      .filter(
        ({ sentBy, kind }) => sentBy === event.id && kind === SENT[event.what]
      )
      .sort((a, b) => a.day.localeCompare(b.day))
      .at(-1) ?? null
  const inOrder = [...events].sort((a, b) => a.id - b.id)
  for (const event of inOrder) {
    const { what, date: day } = event
    const ask = ASKS[what]
    const sent = SENT[what]
    if (ask) asked = { what: ask, dueAt: momentIn(event.detail) }
    if (NEWS.includes(what)) rows.push({ is: 'news', day, event })
    if (sent) {
      const planned = plannedFor(event)
      const dueAt =
        (asked?.what === sent ? asked.dueAt : null) ?? planned?.dueAt ?? null
      rows.push({ is: 'sent', day, event, what: sent, dueAt, planned })
      asked = null
    }
  }
  const isRow = (date: SubmissionDate) =>
    rows.some(
      row =>
        row.is === 'sent' &&
        row.event.id === date.sentBy &&
        row.what === date.kind
    )
  for (const date of s.dates) {
    const { doneOn: day } = date
    if (day === null || isRow(date)) continue
    const at = rows.findIndex(row => row.day > day)
    rows.splice(at === -1 ? rows.length : at, 0, { is: 'own', day, date })
  }
  return rows
}

function roundsOf(s: Submission, events: SubmissionEvent[]): PastRound[] {
  const parts: PastRow[][] = [[]]
  const first: PastRow[] = [{ is: 'submitted', day: s.submittedOn }]
  for (const row of pastRows(s, events)) {
    if (row.is === 'own' && !endsRound(row) && row.day < s.submittedOn) {
      first.splice(-1, 0, row)
      continue
    }
    parts.at(-1)?.push(row)
    if (endsRound(row)) parts.push([])
  }
  const unknown = s.round - (parts.length - 1) // rounds nobody wrote down
  if (unknown > 0)
    return [
      { round: 0, rows: first },
      ...parts.map((rows, i) => ({ round: unknown + i, rows })),
    ]
  return parts.map((rows, round) => ({
    round,
    rows: round === 0 ? [...first, ...rows] : rows,
  }))
}

// ---------------------------------------------------------------------------
// What is to come

const asAsked = (need: Need | null): Asked | null =>
  need === 'ChooseNext' ? null : need

/** What this paper can still expect, in the order it usually comes. */
function expected(s: Submission, rounds: PastRound[]): OpenRow[] {
  const isGone =
    s.next !== null || s.outcome === 'Rejected' || s.outcome === 'Withdrawn'
  const has = (row: PastRow, ...whats: string[]) =>
    'event' in row && whats.includes(row.event.what)
  const now = rounds.at(-1)?.rows ?? []
  // The venue's days are those of this round: before its last news, or the
  // last thing sent, they are of what is over.
  const since = rounds
    .flatMap(r => r.rows)
    .reduce(
      (last, row) => ('event' in row && row.day > last ? row.day : last),
      ''
    )
  const stillToCome = (from: string | null, to: string | null = null) =>
    from !== null && (to ?? from) >= since ? from : null
  const needed = asAsked(s.needs)
  const isConference = s.kind === 'Conference'
  const isUndecided = s.outcome === null

  const asked = (what: Asked, isUsual: boolean): OpenRow[] => {
    if (needed === what)
      return [
        {
          is: 'needed',
          what,
          day: s.dueAt === null ? null : formatDate(new Date(s.dueAt)),
        },
      ]
    if (isMoot(s, what)) return []
    const date = s.dates.find(d => d.kind === what && d.doneOn === null) ?? null
    return date || (isUsual && !isGone)
      ? [{ is: 'asked', what, date, day: date?.day ?? null }]
      : []
  }
  const isAnswered =
    ['ReplySent', 'Revision'].includes(s.stage) ||
    now.some(row => has(row, 'ReplySent', 'RevisionAsked'))
  const hasReviews =
    now.some(row => has(row, 'ReviewsOut', 'RevisionAsked')) ||
    ['ReviewsOut', 'ReplySent', 'Revision'].includes(s.stage)
  const isFinalSent = rounds.some(r =>
    r.rows.some(row => has(row, 'FinalSent'))
  )

  const rows: OpenRow[] = []
  if (isUndecided && !hasReviews && (isConference || s.reviewsOn !== null))
    rows.push({ is: 'reviews', day: stillToCome(s.reviewsOn) })
  rows.push(
    ...asked(
      'Reply',
      isConference && isUndecided && !isAnswered && s.round === 0
    )
  )
  // The next decision comes after the revision that is being written.
  const isRevising = needed === 'Revise'
  if (isRevising) rows.push(...asked('Revise', true))
  if (isUndecided)
    rows.push({
      is: 'decision',
      day: stillToCome(s.decisionFrom, s.decisionTo),
    })
  rows.push(
    ...(isRevising ? [] : asked('Revise', !isConference && isUndecided)),
    ...asked('SendFinal', !isFinalSent)
  )
  return rows
}

function openRows(s: Submission, rounds: PastRound[]): OpenRow[] {
  // A row without a day goes right after the one it usually follows.
  let last = ''
  const placed = expected(s, rounds).map(row => {
    last = row.day ?? last
    return { row, at: last }
  })
  for (const date of s.dates)
    if (date.kind === 'Other' && date.doneOn === null)
      placed.push({ row: { is: 'own', day: date.day, date }, at: date.day })
  return placed
    .sort((a, b) => a.at.localeCompare(b.at)) // keeps the order of equal ones
    .map(({ row }) => row)
}

/** `events` in any order. */
export function timelineOf(s: Submission, events: SubmissionEvent[]): Timeline {
  const rounds = roundsOf(s, events)
  return { rounds, open: openRows(s, rounds) }
}
