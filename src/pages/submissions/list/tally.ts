/**
 * The one count of submissions: the numbers on top, the roles, the groups
 * and the rows shown all come from here, so they cannot disagree.
 *
 * Notable rules:
 * - turned down, withdrawn or sent on (`counts` is false): still a row, but
 *   in no number
 * - "need you" is the exception: a paper turned down waits for the user to
 *   choose where next. It also has those with a date of the user's own
 *   within a week
 * - a number and a role can be chosen together; each is counted among what
 *   the other leaves, so that it says what a click will show
 */
import type { Submission } from '@/lib/tauri-bindings'
import { isYourTurn, nextDate } from '../words'

export const FIGURES = ['papers', 'inReview', 'accepted', 'needYou'] as const
export type Figure = (typeof FIGURES)[number]

export const ROLES = [
  'First',
  'Second',
  'Corresponding',
  'Last',
  'Middle',
] as const
export type Role = (typeof ROLES)[number]

const IS: Record<Figure, (s: Submission, today: string) => boolean> = {
  papers: s => s.counts,
  inReview: s => s.counts && s.outcome === null,
  accepted: s => s.counts && s.outcome === 'Accepted',
  needYou: isYourTurn,
}

/** The user's roles: the place, and corresponding beside it. Somewhere in
 *  the middle is only said when there is nothing else to say. */
export const rolesOf = (s: Submission): Role[] =>
  s.author === 'Middle' && s.isCorresponding
    ? ['Corresponding']
    : s.isCorresponding
      ? [s.author, 'Corresponding']
      : [s.author]

const hasRole = (s: Submission, role: Role | null) =>
  role === null || rolesOf(s).includes(role)

/** The rows to show. "Papers" is no filter: it has those not counted too. */
export const shownOf = (
  all: Submission[],
  figure: Figure,
  role: Role | null,
  today: string
): Submission[] =>
  all.filter(
    s => hasRole(s, role) && (figure === 'papers' || IS[figure](s, today))
  )

const countIn = (rows: Submission[], figure: Figure, today: string): number =>
  rows.filter(s => IS[figure](s, today)).length

export interface Tally {
  figures: Record<Figure, number>
  roles: Record<Role, number>
  conferences: number
  journals: number
}

export function tally(
  all: Submission[],
  figure: Figure,
  role: Role | null,
  today: string
): Tally {
  const ofRole = all.filter(s => hasRole(s, role))
  const inRole = (one: Role) =>
    countIn(
      all.filter(s => hasRole(s, one)),
      figure,
      today
    )
  const papers = ofRole.filter(s => s.counts)
  return {
    figures: {
      papers: papers.length,
      inReview: countIn(ofRole, 'inReview', today),
      accepted: countIn(ofRole, 'accepted', today),
      needYou: countIn(ofRole, 'needYou', today),
    },
    roles: {
      First: inRole('First'),
      Second: inRole('Second'),
      Corresponding: inRole('Corresponding'),
      Last: inRole('Last'),
      Middle: inRole('Middle'),
    },
    conferences: papers.filter(s => s.kind === 'Conference').length,
    journals: papers.filter(s => s.kind === 'Journal').length,
  }
}

/** When each paper's next date is; a reply without one right after what is
 *  late, and what has no date, such as where to go next, last. */
export function byNextDate(rows: Submission[], now = Date.now()): Submission[] {
  const at = (s: Submission) => {
    const next = nextDate(s, now)
    return next?.at ?? (next && s.needs === 'Reply' ? now : Infinity)
  }
  // Those without a date stay as they came.
  return [...rows].sort((a, b) => (at(a) === at(b) ? 0 : at(a) - at(b)))
}

export const needsYou = (
  rows: Submission[],
  today: string,
  now = Date.now()
): Submission[] =>
  byNextDate(
    rows.filter(s => IS.needYou(s, today)),
    now
  )

/** Those shown over the list, so that it stays in sight itself. */
export const firstNeeds = (papers: Submission[]) => papers.slice(0, 3)

// ---------------------------------------------------------------------------
// Groups

export const ORDERS = ['next', 'sent'] as const
/** By the next date, or the last sent first, as Rust gives them. */
export type Order = (typeof ORDERS)[number]

export const GROUPINGS = ['publisher', 'venue', 'status'] as const
export type Grouping = (typeof GROUPINGS)[number]

const STATUSES = [
  'ReviewsOut',
  'Revision',
  'ReplySent',
  'RevisionSent',
  'InReview',
  'WithEditor',
  'Submitted',
  'Decided',
  'Accepted',
  'Rejected',
  'Withdrawn',
]

export interface Group {
  key: string // '' = no publisher
  papers: number // as in the number on top
  notCounted: number
  rows: Submission[]
}

const keyOf: Record<Grouping, (s: Submission) => string> = {
  publisher: s => s.publisher.trim(),
  venue: s => s.venue.trim(),
  status: s => s.outcome ?? s.stage,
}

/** Those with the most papers first; states in the order they need a look. */
export function groupsOf(rows: Submission[], by: Grouping): Group[] {
  const groups = new Map<string, Submission[]>()
  for (const s of rows) {
    const name = keyOf[by](s)
    // "ieee" and "IEEE" are one, under the name met first.
    const key =
      [...groups.keys()].find(k => k.toLowerCase() === name.toLowerCase()) ??
      name
    groups.set(key, [...(groups.get(key) ?? []), s])
  }
  const list = [...groups].map(([key, of]) => {
    const papers = of.filter(s => s.counts).length
    return { key, papers, notCounted: of.length - papers, rows: of }
  })
  return list.sort((a, b) =>
    by === 'status'
      ? STATUSES.indexOf(a.key) - STATUSES.indexOf(b.key)
      : Number(a.key === '') - Number(b.key === '') ||
        b.papers - a.papers ||
        a.key.localeCompare(b.key)
  )
}
