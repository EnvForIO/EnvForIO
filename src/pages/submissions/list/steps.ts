/**
 * Which news a paper can have where it is now, and what its author can have
 * done. Offered in the menus and in "What does it say now?".
 */
import type { TFunction } from 'i18next'
import type { Submission } from '@/lib/tauri-bindings'
import { addDays, daysBetween, formatDate, parseDate } from '@/lib/day-label'
import { comingDates, venueDay, venueDays } from '../words'

/** What a site can say. */
export type News =
  | 'WithEditor'
  | 'InReview'
  | 'ReviewsOut'
  | 'RevisionAsked'
  | 'Accepted'
  | 'Rejected'
  | 'Withdrawn'

const ENDS: News[] = ['Accepted', 'Rejected', 'Withdrawn']

/** The news that make sense from here, the likely first. After each revision
 *  they start over: a paper can go through any number of rounds. */
export function newsFor(s: Submission): News[] {
  if (s.outcome !== null) {
    // Noted by mistake, or the venue thought again.
    return ['InReview', ...ENDS.filter(end => end !== s.outcome)]
  }
  // The user has it: only the venue can end that.
  if (s.stage === 'Revision') return ENDS
  if (s.kind === 'Journal') {
    const all: News[] = [
      'WithEditor',
      'InReview',
      'ReviewsOut',
      'RevisionAsked',
    ]
    return [...all.filter(news => news !== s.stage), ...ENDS]
  }
  const isAgain = s.round > 0
  switch (s.stage) {
    case 'Submitted':
    case 'RevisionSent':
      return isAgain
        ? ['InReview', 'ReviewsOut', 'RevisionAsked', ...ENDS]
        : ['InReview', 'ReviewsOut', ...ENDS]
    case 'InReview':
    case 'WithEditor':
      return isAgain
        ? ['ReviewsOut', 'RevisionAsked', ...ENDS]
        : ['ReviewsOut', ...ENDS]
    default:
      return ['Accepted', 'Rejected', 'RevisionAsked', 'Withdrawn']
  }
}

/** What the user then has to send, and until when is asked. */
export const NEED_AFTER = {
  ReviewsOut: 'Reply',
  RevisionAsked: 'Revise',
  Accepted: 'SendFinal',
} as const

/** What the author does, by one click. */
export type Deed =
  | 'ReplySent'
  | 'RevisionSent'
  | 'FinalSent'
  | 'LetRest'
  | 'WroteToEditor'
  | 'GiveCoauthor'
  | 'TakeBack'

const SENT = {
  Reply: 'ReplySent',
  Revise: 'RevisionSent',
  SendFinal: 'FinalSent',
  ChooseNext: 'LetRest',
} as const

/** A date the user typed for a rebuttal or a response letter is sent the same
 *  way, though the venue's asking for it was never noted. */
export function deedsFor(s: Submission): Deed[] {
  if (s.needs !== null)
    return [SENT[s.needs], s.withCoauthor ? 'TakeBack' : 'GiveCoauthor']
  if (s.outcome !== null) return []
  const typed = comingDates(s).flatMap(({ kind }) =>
    kind === 'Reply' || kind === 'Revise' ? [SENT[kind]] : []
  )
  const deeds: Deed[] = [...new Set(typed)]
  return s.kind === 'Journal' ? [...deeds, 'WroteToEditor'] : deeds
}

const SENDS = {
  ReplySent: 'Reply',
  RevisionSent: 'Revise',
  FinalSent: 'SendFinal',
} as const

/** What it is called on a button, `did`, and once it is done, `told`: by the
 *  name that the venue's kind has for it. */
export function deedText(
  how: 'did' | 'told',
  deed: Deed,
  s: Submission,
  t: TFunction
): string {
  const title = { title: s.title }
  if (deed === 'ReplySent' || deed === 'RevisionSent' || deed === 'FinalSent') {
    if (how === 'did')
      return t(`submissions.paper.mark.${SENDS[deed]}.${s.kind}`)
    return t(`submissions.step.told.${deed}.${s.kind}`, title)
  }
  return t(`submissions.step.${how}.${deed}`, title)
}

export const canGoElsewhere = (s: Submission): boolean =>
  s.next === null && (s.outcome === 'Rejected' || s.outcome === 'Withdrawn')

// ---------------------------------------------------------------------------
// When to look again

export const LOOKS = ['tomorrow', 'twoWeeks', 'month', 'none'] as const
export type Look = (typeof LOOKS)[number]

const DAYS = { tomorrow: 1, twoWeeks: 14, month: 30 }

export const lookOn = (look: Look, today: string): string | null =>
  look === 'none' ? null : formatDate(addDays(parseDate(today), DAYS[look]))

const LATE = 7 // days a venue may be late before it is asked about less often

/**
 * What is decided needs no look, and a venue that has named a day to come
 * reminds by itself. On its day, and for a week after, the news can come any
 * hour: look again tomorrow. While decisions go on, not only on the last day.
 */
export function usualLook(s: Submission, today: string): Look {
  if (s.outcome !== null) return 'none'
  const isDue = venueDays(s).some(day => {
    const over = daysBetween(parseDate(day), parseDate(today))
    return over >= 0 && over <= LATE
  })
  if (isDue) return 'tomorrow'
  const isDeciding = s.decisionFrom !== null && s.decisionFrom <= today
  return venueDay(s, today) !== null && !isDeciding ? 'none' : 'twoWeeks'
}

/** After it the next step is the user's or none, so there is nothing to look
 *  for at the site. */
export const endsWaiting = (news: News, mayReply: boolean): boolean =>
  ENDS.includes(news) ||
  news === 'RevisionAsked' ||
  (news === 'ReviewsOut' && mayReply)
