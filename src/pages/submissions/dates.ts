/** The dates a user adds to a submission: what they are called, which are
 *  still to come. */
import type { TFunction } from 'i18next'
import type {
  Submission,
  SubmissionDate,
  SubmissionDateKind,
  VenueKind,
} from '@/lib/tauri-bindings'

/** "Rebuttal due", "Revision and response letter due", "Camera-ready due" */
export const kindName = (
  kind: Exclude<SubmissionDateKind, 'Other'>,
  venue: VenueKind,
  t: TFunction
): string => t(`submissions.date.${kind}.${venue}`)

/** What a date is called, and how that fits into a sentence. */
export interface Called {
  name: string // "Rebuttal due", "Copyright form"
  bare: string // "Rebuttal", where the day stands beside it
  saysDue: boolean // so a day can follow at once
}

/** As the user typed it: "Slides due", "版权表截止", "スライド締切". */
const DUE = / due$|\s*(?:截止(?:日期?)?|到期日?|截稿日?|締め?切り?|〆切|期限)$/i

export const calledOf = (
  { kind, name }: Pick<SubmissionDate, 'kind' | 'name'>,
  venue: VenueKind,
  t: TFunction
): Called =>
  name || kind === 'Other'
    ? { name, bare: name.replace(DUE, ''), saysDue: DUE.test(name) }
    : {
        name: kindName(kind, venue, t),
        bare: t(`submissions.dateBare.${kind}.${venue}`),
        saysDue: true,
      }

export const dateName = (
  { kind, name }: Pick<SubmissionDate, 'kind' | 'name'>,
  venue: VenueKind,
  t: TFunction
): string => calledOf({ kind, name }, venue, t).name

/** Is it over without having been done? After a decision nothing is sent to
 *  the reviewers any more. It is there again when the decision is deleted. */
export const isMoot = (s: Submission, kind: SubmissionDateKind): boolean =>
  (s.outcome !== null && (kind === 'Reply' || kind === 'Revise')) ||
  (s.outcome !== null && s.outcome !== 'Accepted' && kind === 'SendFinal')

/** Those still to be done, the next one first; none once the paper is no
 *  longer at the venue. */
export const openDates = (s: Submission): SubmissionDate[] =>
  s.next !== null || s.outcome === 'Rejected' || s.outcome === 'Withdrawn'
    ? []
    : s.dates
        .filter(date => date.doneOn === null && !isMoot(s, date.kind))
        .sort((a, b) => a.day.localeCompare(b.day) || a.id - b.id)

/** What venues decide; the user may write any other. */
export const DECISIONS = {
  RevisionAsked: ['Major revision', 'Minor revision', 'Revise and resubmit'],
  Accepted: ['Accept', 'Conditional accept', 'Oral', 'Spotlight', 'Poster'],
  Rejected: ['Reject', 'Desk reject', 'Reject and resubmit'],
} as const
