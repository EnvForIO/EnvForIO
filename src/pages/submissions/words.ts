/**
 * What is said of a submission in few words, the same on every page: where
 * it is, what the user has to do next and by when, and in which role.
 *
 * Notable rules:
 * - all of it was noted by hand, so the days count from the day it came to
 *   its stage, not from the last look at the site
 * - a deadline at night is said with the day to finish on, the one before
 * - a journal without news for 90 days is worth a look, unless the user
 *   wrote to the editor in the last 30
 * - of what the venue asks for and the dates the user added, the sooner one
 *   is said
 */
import i18n from '@/i18n/config'
import { inRow, startSmall } from '@/i18n/words'
import type { TFunction } from 'i18next'
import {
  addDays,
  clock,
  dayRange,
  daysBetween,
  formatDate,
  inText,
  parseDate,
  shortDay,
} from '@/lib/day-label'
import type {
  Submission,
  SubmissionDate,
  VenueKind,
} from '@/lib/tauri-bindings'
import { calledOf, DECISIONS, openDates, type Called } from './dates'

const QUIET_AFTER = 90 // days
const LETTER_RESTS = 30 // days a letter to the editor is given
const SOON = 7 // days, as for ideas and projects

const daysTo = (day: string, today: string) =>
  daysBetween(parseDate(today), parseDate(day))

/** 'Dec 27', 'today': a day in the middle of a sentence. */
export const dayInText = (day: string, today: string): string =>
  inText(shortDay(parseDate(day), parseDate(today)))

// ---------------------------------------------------------------------------
// Where it is

/** Whole days since it came to its stage. 0 for a paper that was added in a
 *  later round: the day known is the one of its first submission. */
export const daysWaiting = (s: Submission, today: string): number =>
  s.round > 0 && s.stageSince === s.submittedOn
    ? 0
    : Math.max(0, -daysTo(s.stageSince, today))

/** A journal that has said nothing for long: amber. */
export function isQuiet(s: Submission, today: string): boolean {
  if (s.kind !== 'Journal' || s.outcome !== null || s.needs !== null)
    return false
  const wrote = s.wroteEditorOn
  const isAnswering = wrote !== null && -daysTo(wrote, today) <= LETTER_RESTS
  return !isAnswering && daysWaiting(s, today) >= QUIET_AFTER
}

/** What the venue decided on last, where the paper's state does not say it
 *  already: "Oral" of an accepted one, "Major revision" of one that is in
 *  review again. '' if there is nothing to add. */
export function decisionText(s: Submission): string {
  const decision = s.decision.trim()
  const isOneOf = (of: keyof typeof DECISIONS) =>
    DECISIONS[of].some(one => one.toLowerCase() === decision.toLowerCase())
  if (/^(accept|reject)(ed)?$/i.test(decision)) return ''
  // A revision asked for earlier is not how it ended.
  if (s.outcome !== null && isOneOf('RevisionAsked')) return ''
  return s.outcome === 'Withdrawn' ? '' : decision
}

/** "In review, R1, 128 days", "2 of 3 reviews in, 40 days", "Major
 *  revision", "Accepted, oral", "Desk reject". R1 is the version at the
 *  venue: the first one sent again. */
export function statusText(s: Submission, today: string, t: TFunction): string {
  const { stage, outcome, reviewsIn, reviewsOf, round } = s
  const decision = decisionText(s)
  if (outcome) {
    // "Conditional accept" says both.
    if (/\b(accept|reject)/i.test(decision)) return decision
    const where = t(`submissions.list.status.${outcome}`)
    return inRow(where, startSmall(decision))
  }
  const where =
    stage === 'InReview' && reviewsIn !== null && reviewsOf !== null
      ? t('submissions.list.reviewsIn', { n: reviewsIn, of: reviewsOf })
      : stage === 'ReplySent'
        ? t(`submissions.list.status.ReplySent.${s.kind}`)
        : (stage === 'Revision' && decision) ||
          (stage === 'RevisionSent'
            ? t(`submissions.list.status.RevisionSent.${s.kind}`)
            : t(`submissions.list.status.${stage}`))
  const text = inRow(
    where,
    round > 0 && t('submissions.list.round', { n: round })
  )
  // How long is only news while others have it, and a venue answers replies
  // on a day of its own.
  const isCounted = !['ReviewsOut', 'Revision', 'ReplySent'].includes(stage)
  const count = daysWaiting(s, today)
  if ((!isCounted && !isQuiet(s, today)) || count === 0) return text
  return t('submissions.list.forDays', { where: text, count })
}

const LAST_NAMED = 9 // the ninth revision; later ones are "R10"

/** What the user is asked for the round, and the answers, each at its own
 *  number: "First submission", "R1, first revision". `at` is the round it is
 *  in, which is always among them. */
export function roundNames(
  kind: VenueKind,
  t: TFunction,
  at = 0
): { label: string; names: string[] } {
  const name = (n: number): string => {
    if (n === 0) return t('submissions.list.version.first')
    const round = t('submissions.list.round', { n })
    if (n > LAST_NAMED) return round
    const nth = t(`submissions.list.nth.${n}`)
    return t('submissions.list.version.revision', { round, nth })
  }
  const length = Math.max(LAST_NAMED, at) + 1
  return {
    label: t(`submissions.list.version.${kind}`),
    names: Array.from({ length }, (_, n) => name(n)),
  }
}

/** What "R2" means, for a tip; null where no round is said. */
export function roundText(s: Submission, t: TFunction): string | null {
  const { round, stage, kind } = s
  if (round === 0 || round > LAST_NAMED || s.outcome !== null) return null
  const nth = t(`submissions.list.nth.${round}`)
  return stage === 'Revision' || stage === 'ReviewsOut'
    ? t('submissions.list.roundAnswered', { nth })
    : t(`submissions.list.roundAt.${kind}`, { nth })
}

/** "As you noted Nov 16" */
export const notedText = (s: Submission, today: string, t: TFunction): string =>
  t('submissions.list.asNoted', {
    day: dayInText(formatDate(new Date(s.notedAt)), today),
  })

/** The conference or journal a paper that was turned down goes on to; not
 *  once it was sent there. */
export const plannedFor = (s: Submission): string | null =>
  s.next === null ? s.plannedFor : null

/** When the venue decides: "Jan 22", "Dec 21 to Dec 22"; null: not said. */
export function decisionDay(s: Submission, today: string): string | null {
  if (s.decisionFrom === null) return null
  if (s.decisionTo === null || s.decisionTo === s.decisionFrom)
    return dayInText(s.decisionFrom, today)
  return dayRange(
    parseDate(s.decisionFrom),
    parseDate(s.decisionTo),
    parseDate(today)
  )
}

/** The days the venue itself has named, for its reviews while they are not
 *  out, and for decisions. */
export function venueDays(s: Submission): string[] {
  const isBefore = ['Submitted', 'WithEditor', 'InReview'].includes(s.stage)
  return [isBefore ? s.reviewsOn : null, s.decisionFrom, s.decisionTo]
    .filter(day => day !== null)
    .sort()
}

/** The next of them after today: what is noted today answers for today. */
export const venueDay = (s: Submission, today: string): string | null =>
  venueDays(s).find(day => day > today) ?? null

// ---------------------------------------------------------------------------
// What is next

const DAY = 86_400_000 // ms

/** When a date of the user's own is over: at its hour, else with its day. */
const endOf = ({ day, dueAt }: SubmissionDate): number =>
  dueAt ?? addDays(parseDate(day), 1).getTime() - 1

/** Names of what happens on a day, not of what has to be ready by then. */
const EVENTS =
  /^(reviews?|decisions?|notification|presentation|talk|poster|conference)\b/i
/** The first two are offered in the form in the interface's language. */
const isEventName = (name: string): boolean =>
  EVENTS.test(name) ||
  [
    i18n.t('submissions.paper.date.reviews'),
    i18n.t('submissions.paper.date.presentation'),
  ].includes(name)

/** The open ones, the first first. What only happens on its day needs no
 *  tick: it is over with it. */
export const comingDates = (
  s: Submission,
  now = Date.now()
): SubmissionDate[] =>
  openDates(s)
    .filter(date => endOf(date) >= now || !isEventName(date.name))
    .sort((a, b) => endOf(a) - endOf(b))

export interface NextDate {
  own: SubmissionDate | null // null: what the submission needs, `dueAt`
  at: number | null // Unix ms; null: not known, or where to go next
}

/**
 * What comes first: what the venue has asked for, or a date the user added
 * that is sooner. A reply without a date is wanted at once, anything else
 * without one within the week.
 */
export function nextDate(s: Submission, now = Date.now()): NextDate | null {
  const [first] = comingDates(s, now)
  const own = first ? { own: first, at: endOf(first) } : null
  if (s.needs === null || (s.needs === 'ChooseNext' && own)) return own
  const needed = { own: null, at: s.dueAt }
  if (own === null) return needed
  const wanted = s.dueAt ?? (s.needs === 'Reply' ? now : now + SOON * DAY)
  // What a coauthor does is not in the way of the user's own.
  const isMine = s.withCoauthor && own.at < now + SOON * DAY
  return isMine || own.at < wanted ? own : needed
}

/** Something is to be done now: what the venue asked for, or a date of the
 *  user's own within the week, or gone by. */
export const isYourTurn = (s: Submission, today: string): boolean =>
  s.isMyTurn ||
  comingDates(s, parseDate(today).getTime()).some(
    date => daysTo(date.finishOn, today) <= SOON
  )

export interface Next {
  text: string
  /** Without the day to finish on, for a narrow column; its day and hour do
   *  not break. Not given where it is the same. */
  brief?: string
  urgency: 'late' | 'soon' | null
}

/** "Rebuttal due Tue 04:00, finish Mon", "Copyright form by Jan 12", "Choose
 *  where next"; null: nothing. */
export function nextText(
  s: Submission,
  today: string,
  t: TFunction,
  now = Date.now()
): Next | null {
  const next = nextDate(s, now)
  if (next === null) return null
  if (next.own !== null) return ownText(next.own, s, today, t, now)
  const needed = neededText(s, today, t, now)
  if (!s.withCoauthor) return needed
  const theirs = (text: string) =>
    t('submissions.list.coauthorDoes', { text: startSmall(text) })
  return {
    text: theirs(needed.text),
    brief: needed.brief && theirs(needed.brief),
    urgency: needed.urgency === 'late' ? 'late' : null,
  }
}

/** What the venue asks for, by the one name its date has everywhere. */
function neededText(
  { needs, kind, dueAt, finishOn }: Submission,
  today: string,
  t: TFunction,
  now: number
): Next {
  if (needs === null || needs === 'ChooseNext')
    return { text: t('submissions.list.next.ChooseNext'), urgency: null }
  const called = calledOf({ kind: needs, name: '' }, kind, t)
  if (dueAt === null)
    return {
      text: t('submissions.list.next.open', { name: called.name }),
      // The time to reply is short: not knowing it is no reason to be calm.
      urgency: needs === 'Reply' ? 'soon' : null,
    }
  const day = formatDate(new Date(dueAt))
  const due = { day, dueAt, finishOn: finishOn ?? day }
  return dueWords(due, called, today, t, now)
}

const NAME = 28 // letters of a long name, so that the day after it is seen

export const short = (name: string, most = NAME): string =>
  name.length > most + 4 ? `${name.slice(0, most).trimEnd()}…` : name

function ownText(
  date: SubmissionDate,
  s: Submission,
  today: string,
  t: TFunction,
  now: number,
  isWhole = false
): Next {
  const called = calledOf(date, s.kind, t)
  if (isWhole) return dueWords(date, called, today, t, now)
  const cut = { name: short(called.name), bare: short(called.bare) }
  return dueWords(date, { ...called, ...cut }, today, t, now)
}

/** All that is still to come, whole and in order, for a tip. */
export function allText(
  s: Submission,
  today: string,
  t: TFunction,
  now = Date.now()
): string {
  const own = comingDates(s, now).map(date => ({
    at: endOf(date),
    text: ownText(date, s, today, t, now, true).text,
  }))
  const needed =
    s.needs === null
      ? []
      : [{ at: s.dueAt ?? 0, text: neededText(s, today, t, now).text }]
  return [...needed, ...own]
    .sort((a, b) => a.at - b.at)
    .map(({ text }) => text)
    .join('\n')
}

/** The name, the day, its hour where that matters, and the day to finish on
 *  if the deadline is at night. "Rebuttal due" has its "due"; a talk is on
 *  its day and never late; anything else is "by" it. */
function dueWords(
  { day, dueAt, finishOn }: Pick<SubmissionDate, 'day' | 'dueAt' | 'finishOn'>,
  { name, bare, saysDue }: Called,
  today: string,
  t: TFunction,
  now: number
): Next {
  const isAtNight = finishOn !== day
  // Far off the hour does not matter, unless it takes a day away.
  const away = daysTo(day, today)
  const isNear = away >= -1 && away <= SOON
  const label = dayInText(day, today)
  const when =
    dueAt !== null && (isNear || isAtNight) ? `${label} ${clock(dueAt)}` : label
  const isEvent = isEventName(name)
  const isLate = !isEvent && (dueAt === null ? day < today : dueAt < now)
  const how = isLate ? 'late' : isEvent || saysDue ? 'named' : 'by'
  const said = (when: string) =>
    t(`submissions.list.next.${how}`, {
      when,
      name: isLate ? bare : name,
    })
  const text = said(when)
  return {
    text:
      !isLate && isAtNight && finishOn >= today
        ? t('submissions.list.finish', {
            text,
            day: dayInText(finishOn, today),
          })
        : text,
    brief: said(when.replaceAll(' ', '\u00a0')),
    urgency: isLate ? 'late' : daysTo(finishOn, today) <= SOON ? 'soon' : null,
  }
}

/** The colour of what is next, or late. */
export const URGENCY_TEXT = { late: 'text-destructive', soon: 'text-soon' }

// ---------------------------------------------------------------------------
// Whose

/** "first author, corresponding", "coauthor" */
export function roleText(s: Submission, t: TFunction): string {
  return inRow(
    t(`submissions.list.author.${s.author}`),
    s.isCorresponding && t('submissions.list.author.corresponding')
  )
}
