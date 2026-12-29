/**
 * A new submission while it is typed. What the venue's name tells (kind,
 * publisher, site) fills in until the user says otherwise.
 */
import { formatDate } from '@/lib/day-label'
import type {
  AuthorPlace,
  Idea,
  NewSubmission,
  Submission,
  VenueGuess,
  VenueKind,
} from '@/lib/tauri-bindings'
import type { Due } from '../DueField'

export interface Draft {
  title: string
  venue: string
  sentOn: string | null // null: not said, see `sentOnOf`
  kind: VenueKind | null // null: as the venue's name tells
  publisher: string | null
  site: string | null
  number: string
  ideaId: number | null
  projectId: number | null
  previousId: number | null
  author: AuthorPlace
  isCorresponding: boolean
  /** Known already, for a paper that is on its way: until when its rebuttal,
   *  or a journal's revision and response letter, is due. */
  due: Due
  decisionOn: string | null // of a conference
  round: number // of the version the venue has: 1 is R1
  /** The user is writing a revision. null: not said, so a date for the
   *  response letter tells. */
  isWithMe: boolean | null
}

/** What to start with: what the page that asks knows, else what the paper it
 *  goes on from has. */
export function draftFrom(
  known: Partial<NewSubmission>,
  previous: Submission | undefined
): Draft {
  return {
    title: known.title ?? previous?.title ?? '',
    venue: known.venue ?? '',
    sentOn: known.submittedOn ?? null,
    kind: known.kind ?? null,
    publisher: known.publisher || null,
    site: known.site || null,
    number: known.number ?? '',
    ideaId: known.ideaId ?? previous?.idea?.id ?? null,
    projectId: known.projectId ?? null,
    previousId: known.previousId ?? null,
    author: known.author ?? previous?.author ?? 'First',
    isCorresponding:
      known.isCorresponding ?? previous?.isCorresponding ?? false,
    due: null,
    decisionOn: null,
    round: 0,
    isWithMe: null,
  }
}

/** The idea that has the paper's own title, if there is one. */
export function ideaNamed(ideas: Idea[], title: string): Idea | undefined {
  const plain = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase()
  const name = plain(title)
  return name === '' ? undefined : ideas.find(i => plain(i.title) === name)
}

/** An idea fills in what is still empty, and the title. */
export const withIdea = (draft: Draft, idea: Idea): Draft => ({
  ...draft,
  ideaId: idea.id,
  projectId: idea.projectId,
  title: idea.title,
  venue: draft.venue.trim() === '' ? idea.venue : draft.venue,
})

export const filled = (draft: Draft, guess: VenueGuess | null) => ({
  kind: draft.kind ?? guess?.kind ?? 'Conference',
  publisher: draft.publisher ?? guess?.publisher ?? '',
  site: draft.site ?? guess?.site ?? '',
})

/** A conference seldom asks for a revision: only then it has a round. */
export const asksWhere = (draft: Draft, kind: VenueKind): boolean =>
  kind === 'Journal' || draft.round > 0

/** Is it with the user, who has to revise it, or at the venue? */
export const isToRevise = (draft: Draft, kind: VenueKind): boolean =>
  asksWhere(draft, kind) &&
  (draft.isWithMe ?? (kind === 'Journal' && draft.due !== null))

/** What the due date in the form is for. */
export const dueKind = (draft: Draft, kind: VenueKind): 'Reply' | 'Revise' =>
  kind === 'Journal' || isToRevise(draft, kind) ? 'Revise' : 'Reply'

/** It has been at the venue for a while: a later version, or a revision. */
export const isUnderWay = (draft: Draft, kind: VenueKind): boolean =>
  draft.round > 0 || isToRevise(draft, kind)

/** The day it was (first) sent. Not said it is today, but for a paper that
 *  is under way or goes on from another: that one was not sent today just
 *  because it is written down today. */
export const sentOnOf = (
  draft: Draft,
  kind: VenueKind,
  today: string
): string | null =>
  draft.sentOn ??
  (draft.previousId !== null || isUnderWay(draft, kind) ? null : today)

export type Missing =
  'title' | 'venue' | 'sentOn' | 'firstSentOn' | 'toCome' | 'due'

/** What keeps it from being added, the first thing. */
export function missingIn(
  draft: Draft,
  kind: VenueKind,
  today: string
): Missing | null {
  const sentOn = sentOnOf(draft, kind, today)
  if (draft.title.trim() === '') return 'title'
  if (draft.venue.trim() === '') return 'venue'
  if (sentOn === null) return isUnderWay(draft, kind) ? 'firstSentOn' : 'sentOn'
  if (sentOn > today) return 'toCome'
  return draft.due === 'incomplete' ? 'due' : null
}

export function toNew(
  draft: Draft & { sentOn: string },
  guess: VenueGuess | null
): NewSubmission {
  const { kind, publisher, site } = filled(draft, guess)
  const { due, decisionOn } = draft
  return {
    title: draft.title.trim(),
    venue: draft.venue.trim(),
    kind,
    submittedOn: draft.sentOn,
    publisher: publisher.trim(),
    number: draft.number.trim(),
    site: site.trim(),
    ideaId: draft.ideaId,
    projectId: draft.projectId,
    previousId: draft.previousId,
    author: draft.author,
    isCorresponding: draft.isCorresponding,
    round: draft.round,
    decisionOn: [kind === 'Conference' ? decisionOn : null, null],
    dates:
      typeof due === 'number'
        ? [
            {
              kind: dueKind(draft, kind),
              name: '',
              day: formatDate(new Date(due)),
              dueAt: due,
              doneOn: null,
            },
          ]
        : [],
    toRevise: isToRevise(draft, kind),
  }
}
