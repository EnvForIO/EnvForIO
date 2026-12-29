/**
 * Reviews by round of revision (0: of what was sent first), and the points
 * that belong to them. A point to no reviewer is of the last round.
 */
import { isMeta } from '@/api/submission-edits'
import type { Review, ReviewPoint, Reviews } from '@/lib/tauri-bindings'

export interface Round {
  round: number
  reviews: Review[]
  points: ReviewPoint[]
}

export const lastRound = (reviews: Review[]): Review[] => {
  const last = Math.max(0, ...reviews.map(r => r.round))
  return reviews.filter(r => r.round === last)
}

const metaLast = (reviews: Review[]): Review[] => [
  ...reviews.filter(r => !isMeta(r)),
  ...reviews.filter(isMeta),
]

/** The last one first; there is always one. */
export function roundsOf({ reviews, points }: Reviews): Round[] {
  const numbers = [...new Set(reviews.map(r => r.round))].sort((a, b) => b - a)
  const last = numbers[0] ?? 0
  const roundOf = new Map(reviews.map(r => [r.id, r.round]))
  return (numbers.length > 0 ? numbers : [0]).map(round => ({
    round,
    reviews: metaLast(reviews.filter(r => r.round === round)),
    points: points.filter(
      p => (roundOf.get(p.reviewId ?? -1) ?? last) === round
    ),
  }))
}

/** All points with those of one round in a new order. */
export function reordered(all: ReviewPoint[], own: number[]): number[] {
  const next = [...own]
  return all.map(p => (own.includes(p.id) ? (next.shift() ?? p.id) : p.id))
}

/** `id` one place up or down, or null when it is at the end. */
export function movedBy(
  ids: number[],
  id: number,
  by: -1 | 1
): number[] | null {
  const at = ids.indexOf(id)
  const to = at + by
  if (at === -1 || to < 0 || to >= ids.length) return null
  const rest = ids.filter(x => x !== id)
  return [...rest.slice(0, to), id, ...rest.slice(to)]
}

/** `id` dropped just before or after `target`. */
export function movedTo(
  ids: number[],
  id: number,
  target: number,
  isAfter: boolean
): number[] {
  if (id === target) return ids
  const rest = ids.filter(x => x !== id)
  const at = rest.indexOf(target) + (isAfter ? 1 : 0)
  return [...rest.slice(0, at), id, ...rest.slice(at)]
}

/** What each point is numbered on the page: from 1 in every round. */
export const numbersOf = (all: Reviews): Map<number, number> =>
  new Map(
    roundsOf(all).flatMap(({ points }) =>
      points.map((p, i): [number, number] => [p.id, i + 1])
    )
  )

/** The id of a point's row on the page, to give it the focus. */
export const pointRowId = (id: number) => `review-point-${id}`
export const replyFieldId = (id: number) => `review-reply-${id}`
