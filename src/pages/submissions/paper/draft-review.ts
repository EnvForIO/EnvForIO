/** A review read from a pasted text while it is checked: all of it as typed,
 *  and what keeps it from being kept. */
import type { TFunction } from 'i18next'
import type { Review, ReviewChange, ReviewDraft } from '@/lib/tauri-bindings'
import { isAbove, readNumber } from './numbers'

export const NUMBERS = [
  'score',
  'scoreMax',
  'confidence',
  'confidenceMax',
] as const
export type NumberName = (typeof NUMBERS)[number]

export interface Draft extends Record<NumberName, string> {
  key: number
  reviewer: string
  recommendation: string
  text: string
  isMeta: boolean
  named: string // as the text names him; '' if it does not
  target: number | null // the review whose text this is; null: a new one
}

export const EMPTY: Omit<Draft, 'key' | 'reviewer' | 'text'> = {
  score: '',
  scoreMax: '',
  confidence: '',
  confidenceMax: '',
  recommendation: '',
  isMeta: false,
  named: '',
  target: null,
}

export type DraftField = 'reviewer' | 'text' | NumberName

export interface DraftProblem {
  field: DraftField
  text: string
}

export const fieldId = (key: number, field: DraftField) =>
  `pasted-${key}-${field}`

/** The first thing that is missing or wrong; null: it can be kept. */
export function problemOf(
  d: Draft,
  scoreMax: number | null, // of the reviews kept already
  t: TFunction,
  needsText = true
): DraftProblem | null {
  const text = {
    field: 'text',
    text: t('submissions.review.needsText'),
  } as const
  if (d.target !== null) return d.text.trim() === '' ? text : null
  if (d.reviewer.trim() === '')
    return { field: 'reviewer', text: t('submissions.review.needsName') }
  for (const field of NUMBERS)
    if (readNumber(d[field]) === undefined)
      return { field, text: t('submissions.paper.badNumber') }
  const number = (name: NumberName) => readNumber(d[name]) ?? null
  const pairs = [
    { field: 'score', max: number('scoreMax') ?? scoreMax },
    { field: 'confidence', max: number('confidenceMax') },
  ] as const
  for (const { field, max } of pairs)
    if (isAbove(number(field), max))
      return { field, text: t('submissions.paper.aboveMax', { max }) }
  return needsText && d.text.trim() === '' ? text : null
}

/** As it is kept. */
export function toReview(d: Draft): ReviewDraft {
  const number = (name: NumberName) => readNumber(d[name]) ?? null
  return {
    reviewer: d.reviewer.trim(),
    recommendation: d.recommendation.trim(),
    text: d.text,
    score: number('score'),
    scoreMax: number('scoreMax'),
    confidence: number('confidence'),
    confidenceMax: number('confidenceMax'),
    isMeta: d.isMeta,
  }
}

/** "Reviewer 2": the app counted him, nobody named him. */
const isCounted = (name: string, t: TFunction): boolean =>
  name.replace(/\d+$/, '0') ===
  t('submissions.review.reviewerNumber', { number: 0 })

/** The name that the text brings to a reviewer who has none of his own yet:
 *  a reply goes under it. null: his stays. */
export const newNameOf = (
  { named }: Draft,
  { reviewer }: Review,
  t: TFunction
): string | null =>
  named !== '' && isCounted(reviewer, t) && !isCounted(named, t) ? named : null

/** What a text brings to a reviewer who is here already: only what he does not
 *  have yet. */
export function changesOf(
  d: Draft,
  review: Review,
  t: TFunction
): ReviewChange[] {
  const { score, confidence, confidenceMax, recommendation } = toReview(d)
  const changes: ReviewChange[] = [{ text: d.text }]
  const name = newNameOf(d, review, t)
  if (name !== null) changes.push({ reviewer: name })
  if (review.score === null && score !== null) changes.push({ score })
  if (review.confidence === null && confidence !== null)
    changes.push({ confidence: [confidence, confidenceMax] })
  if (review.recommendation === '' && recommendation !== '')
    changes.push({ recommendation })
  return changes
}
