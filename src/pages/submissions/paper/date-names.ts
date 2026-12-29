/** What a new date is usually called, and which kind that makes it. */
import type { TFunction } from 'i18next'
import type { Submission, SubmissionDateKind } from '@/lib/tauri-bindings'
import { kindName } from '../dates'
import type { Asked } from './timeline'

export interface Suggestion {
  label: string
  kind: SubmissionDateKind
  isPast: boolean // something that has been
}

const ASKED: Asked[] = ['Reply', 'Revise', 'SendFinal']
const OTHER = ['copyright', 'registration', 'presentation'] as const

/** The kinds that can have an open date: one each, and none of what is needed
 *  now, whose date is the submission's own. */
const freeKinds = (s: Submission): Asked[] =>
  ASKED.filter(
    kind =>
      // A journal wants a revision with its letter, not a reply alone.
      !(kind === 'Reply' && s.kind === 'Journal') &&
      s.needs !== kind &&
      !s.dates.some(date => date.kind === kind && date.doneOn === null)
  )

export function suggestionsFor(s: Submission, t: TFunction): Suggestion[] {
  const own = (key: string, isPast: boolean): Suggestion => ({
    label: t(`submissions.paper.date.${key}`),
    kind: 'Other',
    isPast,
  })
  return [
    ...freeKinds(s).map(kind => ({
      label: kindName(kind, s.kind, t),
      kind,
      isPast: false,
    })),
    {
      label: t(`submissions.paper.sent.Revise.${s.kind}`),
      kind: 'Revise',
      isPast: true,
    },
    own('reviews', true),
    ...OTHER.map(key => own(key, false)),
  ]
}

const plain = (text: string) => text.trim().toLowerCase()

/** What is typed is one of the usual ones also when it was not picked. */
export const suggestionOf = (
  typed: string,
  all: Suggestion[]
): Suggestion | undefined => all.find(s => plain(s.label) === plain(typed))
