/** A line of a submission's history in words: the step, and its detail. */
import { startSmall } from '@/i18n/words'
import type { TFunction } from 'i18next'
import { inText } from '@/lib/day-label'
import type {
  Submission,
  SubmissionEvent,
  VenueKind,
} from '@/lib/tauri-bindings'
import { kindName } from '../dates'
import { dueText } from '../due'
import { ASKS, momentIn, SENT } from './timeline'

/** As Rust keeps it: "Reviewer 2: 4 to 5". */
const CHANGE = /^(.*): (\S+) to (\S+)$/

/** "Major revision, response letter due Mar 3 23:59", "Rebuttal sent".
 *  `round`: the one it was in, "" for the first. */
export function eventText(
  { what, detail, decision }: SubmissionEvent,
  venue: VenueKind,
  t: TFunction,
  round = ''
): string {
  if (what === 'ScoreChanged' && detail !== '') {
    const [, reviewer, from, to] = CHANGE.exec(detail) ?? []
    return reviewer
      ? t('submissions.paper.scoreChange', { reviewer, from, to })
      : detail
  }
  if (what === 'Planned')
    return t('submissions.list.plannedFor', { venue: detail })
  if (what === 'Coauthor' && detail === 'no')
    return t('submissions.paper.event.TakenBack')

  const at = momentIn(detail)
  const when =
    at === null ? null : inText(dueText(at)).replaceAll(' ', '\u00a0')
  if (what === 'DueAt') {
    const text =
      when === null
        ? t('submissions.paper.event.DueAt')
        : t('submissions.paper.eventBy.DueAt', { at: when })
    return round === ''
      ? text
      : t('submissions.paper.eventIn', { step: text, round })
  }

  const sent = SENT[what]
  // The venue's words say what they came with. Never the name of an event as
  // Rust has it.
  const step =
    decision ||
    (sent
      ? t(`submissions.paper.sent.${sent}.${venue}`)
      : t(`submissions.paper.event.${what}`, {
          defaultValue: t('submissions.paper.event.other'),
        }))
  if (sent === 'Revise' && detail !== '')
    return t('submissions.paper.eventRound', { step, round: detail })
  const asked = ASKS[what]
  return asked && when !== null
    ? t('submissions.paper.stepWith', {
        step,
        what: startSmall(kindName(asked, venue, t)),
        when,
      })
    : step
}

/** Of a plan for another venue. Only the last one can still hold, and it is
 *  called as its project is now. `events`: all of the paper's. */
export function planText(
  event: SubmissionEvent,
  events: SubmissionEvent[],
  { plannedFor, next }: Submission,
  t: TFunction
): string {
  const isLast = !events.some(e => e.what === 'Planned' && e.id > event.id)
  const venue = plannedFor ?? event.detail
  return isLast && (plannedFor !== null || next !== null)
    ? t('submissions.list.plannedFor', { venue })
    : t('submissions.list.wasPlannedFor', { venue: event.detail })
}
