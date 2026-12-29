/**
 * A submission's facts, reviews and points: the only place the frontend calls
 * their commands. What is typed goes through `saves.ts`, one field at a time,
 * and all writes to one submission wait for each other. So a slow save cannot
 * bring an old text back, and Undo of a deletion has every word.
 */
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import {
  commands,
  unwrapResult,
  type FoundReview,
  type JobIdea,
  type NewPoint,
  type PointChange,
  type Review,
  type ReviewChange,
  type ReviewDraft,
  type ReviewPoint,
  type Reviews,
  type Submission,
  type SubmissionChange,
} from '@/lib/tauri-bindings'
import { inLane, readEditable, saveEdit, type Editable } from './saves'
import { refetchSubmissions, submissionKeys } from './submissions'

const lane = (id: number) => `submission ${id}`

/** An area chair's or editor's own, whose score is the overall one. */
export const isMeta = (review: Review): boolean => review.isMeta

/** One of the words of a review or a point, or the points in a new order. */
type ReviewsChange =
  | { review: number; change: ReviewChange }
  | { point: number; change: PointChange }
  | { order: number[] }

// ---------------------------------------------------------------------------
// How a change looks until it is saved

function changed(
  s: Submission,
  change: SubmissionChange,
  ideas: JobIdea[]
): Submission {
  if ('idea' in change)
    return { ...s, idea: ideas.find(i => i.id === change.idea) ?? null }
  if ('corresponding' in change)
    return { ...s, isCorresponding: change.corresponding }
  if ('dueAt' in change)
    // Which day to finish on is worked out in Rust.
    return { ...s, dueAt: change.dueAt, finishOn: null }
  if ('decisionOn' in change) {
    const [decisionFrom, decisionTo] = change.decisionOn
    return { ...s, decisionFrom, decisionTo }
  }
  if ('reviewCount' in change) {
    const [reviewsIn, reviewsOf] = change.reviewCount
    return { ...s, reviewsIn, reviewsOf }
  }
  if ('overall' in change) {
    const [overall, overallMax] = change.overall
    return { ...s, overall, overallMax }
  }
  return { ...s, ...change }
}

function changedReview(review: Review, change: ReviewChange): Review {
  if ('score' in change) {
    // The first score stays as the old one, until the review is back at it.
    const before = review.scoreBefore ?? review.score
    return {
      ...review,
      score: change.score,
      scoreBefore: before === change.score ? null : before,
    }
  }
  if ('confidence' in change) {
    const [confidence, confidenceMax] = change.confidence
    return { ...review, confidence, confidenceMax }
  }
  return { ...review, ...change }
}

function changedPoint(point: ReviewPoint, change: PointChange): ReviewPoint {
  if ('run' in change)
    return change.run === null ? { ...point, run: null } : point
  if ('quote' in change) return { ...point, quote: change.quote || null }
  if ('asTask' in change) return point // the task's id comes from Rust
  return { ...point, ...change }
}

function changedReviews(all: Reviews, to: ReviewsChange): Reviews {
  if ('order' in to) {
    const place = new Map(to.order.map((id, at) => [id, at]))
    const at = (p: ReviewPoint) => place.get(p.id) ?? place.size // a new one
    return { ...all, points: [...all.points].sort((a, b) => at(a) - at(b)) }
  }
  if ('review' in to)
    return {
      ...all,
      reviews: all.reviews.map(r =>
        r.id === to.review ? changedReview(r, to.change) : r
      ),
    }
  return {
    ...all,
    points: all.points.map(p =>
      p.id === to.point ? changedPoint(p, to.change) : p
    ),
  }
}

// ---------------------------------------------------------------------------
// What can be edited

const editableFacts = (
  client: QueryClient,
  id: number
): Editable<Submission, SubmissionChange> => ({
  key: submissionKeys.one(id),
  lane: lane(id),
  read: async () => unwrapResult(await commands.getSubmission(id)),
  write: async change =>
    unwrapResult(await commands.changeSubmission(id, change)),
  apply: (s, change) =>
    changed(
      s,
      change,
      client.getQueryData<JobIdea[]>(['jobs', 'ideas', false]) ?? []
    ),
  field: change => Object.keys(change).join(),
})

const editableReviews = (id: number): Editable<Reviews, ReviewsChange> => {
  const read = async () => unwrapResult(await commands.getReviews(id))
  return {
    key: submissionKeys.reviews(id),
    lane: lane(id),
    read,
    write: async to => {
      if ('order' in to) unwrapResult(await commands.movePoints(id, to.order))
      else if ('review' in to)
        unwrapResult(await commands.changeReview(to.review, to.change))
      else unwrapResult(await commands.changePoint(to.point, to.change))
      return read()
    },
    apply: changedReviews,
    field: to =>
      'order' in to
        ? 'order'
        : 'review' in to
          ? `review ${to.review} ${Object.keys(to.change).join()}`
          : `point ${to.point} ${Object.keys(to.change).join()}`,
  }
}

// ---------------------------------------------------------------------------
// Hooks

export const useSubmission = (id: number) =>
  useQuery({
    queryKey: submissionKeys.one(id),
    queryFn: ({ client }) => readEditable(client, editableFacts(client, id)),
  })

export const useReviewsAndPoints = (id: number | null) =>
  useQuery({
    queryKey: submissionKeys.reviews(id ?? -1),
    queryFn: ({ client }) => readEditable(client, editableReviews(id ?? -1)),
    enabled: id !== null,
  })

export type SaveFact = (change: SubmissionChange) => Promise<boolean>

/** Each resolves to whether it was saved; the user is told if not. */
export function useSaveFact(id: number): SaveFact {
  const save = useSaveFactOf()
  return change => save(id, change)
}

/** The same for several submissions. */
export function useSaveFactOf() {
  const client = useQueryClient()
  return (id: number, change: SubmissionChange): Promise<boolean> =>
    saveEdit(
      client,
      editableFacts(client, id),
      change,
      () => void refetchSubmissions(client)
    )
}

export function useSaveReviews(id: number) {
  const client = useQueryClient()
  const save = (to: ReviewsChange) =>
    saveEdit(
      client,
      editableReviews(id),
      to,
      () => void refetchSubmissions(client)
    )
  return {
    review: (review: number, change: ReviewChange) => save({ review, change }),
    point: (point: number, change: PointChange) => save({ point, change }),
    order: (order: number[]) => save({ order }),
  }
}

/** A write that waits for the edits before it. */
function useAfterEdits<In, Out>(id: number, run: (input: In) => Promise<Out>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: In) => inLane(client, lane(id), () => run(input)),
    onSettled: () => refetchSubmissions(client),
  })
}

export type PointToAdd = Omit<NewPoint, 'submissionId'>

/** What became of adding points: `left` begins with the one that failed. */
export interface Added {
  added: ReviewPoint[]
  left: PointToAdd[]
  error: unknown
}

/**
 * One after the other, so that they keep their order. Each is its own
 * command, so a failure must not start all of them again, neither here nor by
 * the user: it does not throw, and says what is left to add. One that fails
 * is tried once more, as every other write is.
 */
export const useAddPoints = (id: number) =>
  useAfterEdits(id, async (points: PointToAdd[]): Promise<Added> => {
    const added: ReviewPoint[] = []
    const add = async (point: PointToAdd) =>
      unwrapResult(await commands.addPoint({ ...point, submissionId: id }))
    for (const [i, point] of points.entries()) {
      try {
        added.push(await add(point).catch(() => add(point)))
      } catch (error) {
        return { added, left: points.slice(i), error }
      }
    }
    return { added, left: [], error: null }
  })

/** Gives the change's id, to undo it. */
export const useDeletePoint = (id: number) =>
  useAfterEdits(id, async (point: number) =>
    unwrapResult(await commands.deletePoint(point))
  )

/** Gives the change's id, to undo it; null if the task had gone already. */
export const useDeleteTaskOfPoint = (id: number) =>
  useAfterEdits(id, async (point: number) =>
    unwrapResult(await commands.deleteTaskOfPoint(point))
  )

/** Gives the change's id, to undo it. */
export const useDeleteReview = (id: number) =>
  useAfterEdits(id, async (review: number) =>
    unwrapResult(await commands.deleteReview(review))
  )

export const useDeleteTexts = (id: number) =>
  useAfterEdits(id, async () =>
    unwrapResult(await commands.deleteReviewTexts(id))
  )

/** Reviews read from a pasted text: new ones, and what belongs to reviewers
 *  who are here already. */
export interface Pasted {
  added: ReviewDraft[]
  found: FoundReview[]
}

/** All of them or none. Gives the change's id, to undo it; null if nothing
 *  changed. */
export const useKeepPasted = (id: number) =>
  useAfterEdits(id, async ({ added, found }: Pasted) =>
    unwrapResult(await commands.keepReviews(id, added, found))
  )

/** Only reads the text; nothing is kept. */
export const readPasted = async (text: string): Promise<ReviewDraft[]> =>
  unwrapResult(await commands.readReviews(text))

/** Gives the change's id, to undo it. Waits for the edits, as above. */
export function useDeleteSubmission() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: number) =>
      inLane(client, lane(id), async () =>
        unwrapResult(await commands.deleteSubmission(id))
      ),
    onSettled: () => refetchSubmissions(client),
  })
}
