/**
 * The replies as they go to the reviewers: by reviewer, each passage quoted
 * and the reply under it, in Markdown. Points without a reply are left out.
 * What EnvForIO adds itself is English in every language of the interface:
 * reviewers read it.
 */
import type { TFunction } from 'i18next'
import type { Review, ReviewPoint } from '@/lib/tauri-bindings'
import { firstWords } from '@/pages/ideas/first-words'
import { withoutNumber } from './numbered'

export interface Reply {
  id: number // of its point
  title: string
  quote: string | null
  text: string // Markdown, as the user wrote it
}

export interface ReplyGroup {
  /** null: to no reviewer in particular; "earlier": about a review that is
   *  not here, as of the venue before. */
  review: number | null | 'earlier'
  reviewer: string // on the screen
  heading: string // in what is copied
  replies: Reply[]
}

const ownName = (point: ReviewPoint): string =>
  withoutNumber(point.title) ||
  withoutNumber(point.quote ?? '')
    .trim()
    .replace(/\s+/g, ' ') ||
  firstWords(point.reply)

/** What a point is called where only a line of it fits. Its passage may have
 *  been deleted. */
export const pointName = (point: ReviewPoint, t: TFunction): string =>
  ownName(point) || t('submissions.point.unnamed')

/** The point whose reply this one has; itself, when it has its own. */
export function answeredBy(
  point: ReviewPoint,
  points: ReviewPoint[]
): ReviewPoint {
  const seen = new Set<number>()
  let at = point
  while (at.sameAs !== null && !seen.has(at.id)) {
    seen.add(at.id)
    const next = points.find(p => p.id === at.sameAs)
    if (!next) break
    at = next
  }
  return at
}

export const hasReply = (point: ReviewPoint, points: ReviewPoint[]): boolean =>
  answeredBy(point, points).reply.trim() !== ''

const NAME = 60 // letters

/** `points`: all of the submission's, as another round may have the reply. */
export function replyGroups(
  reviews: Review[],
  own: ReviewPoint[],
  points: ReviewPoint[],
  t: TFunction
): ReplyGroup[] {
  const placeOf = (point: ReviewPoint): ReplyGroup['review'] =>
    point.reviewId ?? (point.from || point.quote ? 'earlier' : null)
  const groupOf = (
    review: ReplyGroup['review'],
    reviewer: string,
    heading = reviewer
  ): ReplyGroup => {
    const to = own.filter(p => placeOf(p) === review && hasReply(p, points))
    const replies = to.map(point => {
      const by = answeredBy(point, points)
      const name = ownName(by)
      const short =
        name.length > NAME ? `${name.slice(0, NAME).trimEnd()}…` : name
      // Said once to a reviewer; another one gets it in full, as they may
      // not read each other's replies.
      const text =
        by.id !== point.id && to.includes(by)
          ? `Please see the reply to ${short ? `“${short}”` : 'your other point'}.`
          : by.reply.trim()
      return {
        id: point.id,
        title: withoutNumber(point.title),
        quote: point.quote && withoutNumber(point.quote),
        text,
      }
    })
    return { review, reviewer, heading, replies }
  }
  return [
    ...reviews.map(r => groupOf(r.id, r.reviewer)),
    groupOf(null, t('submissions.review.toAll'), 'To all reviewers'),
    groupOf(
      'earlier',
      t('submissions.review.toEarlier'),
      'To an earlier review'
    ),
  ].filter(group => group.replies.length > 0)
}

const quoted = (text: string) =>
  text
    .split('\n')
    .map(line => `> ${line}`.trimEnd())
    .join('\n')

/** What goes to one reviewer. */
export const toMarkdown = ({ replies }: ReplyGroup): string =>
  replies
    .map(({ title, quote, text }) =>
      [title && `**${title}**`, quote && quoted(quote), text]
        .filter(Boolean)
        .join('\n\n')
    )
    .join('\n\n')

/** To all of them, each under their name. */
export const allToMarkdown = (groups: ReplyGroup[]): string =>
  groups.map(g => `## ${g.heading}\n\n${toMarkdown(g)}`).join('\n\n')
