/** A made-up submission for the tests here: in review, nothing to do. */
import type { Submission, SubmissionDate } from '@/lib/tauri-bindings'

export const submission = (more: Partial<Submission> = {}): Submission => ({
  id: 1,
  title: 'Message budgets',
  venue: 'AAMAS 2027',
  kind: 'Conference',
  publisher: 'OpenReview',
  number: '482',
  site: '',
  idea: null,
  projectId: null,
  previous: null,
  next: null,
  author: 'First',
  isCorresponding: false,
  submittedOn: '2026-10-08',
  stage: 'InReview',
  stageSince: '2026-10-08',
  round: 0,
  outcome: null,
  decision: '',
  dates: [],
  needs: null,
  dueAt: null,
  finishOn: null,
  withCoauthor: false,
  isMyTurn: false,
  counts: true,
  notedAt: 0,
  lookOn: null,
  wroteEditorOn: null,
  reviewsOn: null,
  decisionFrom: null,
  decisionTo: null,
  reviewsIn: null,
  reviewsOf: null,
  scores: [],
  average: null,
  scoreMax: null,
  overall: null,
  overallMax: null,
  note: '',
  taskId: null,
  plannedFor: null,
  points: 0,
  pointsDone: 0,
  ...more,
})

/** A date of the user's own: a whole day, still open. */
export const ownDate = (
  more: Partial<SubmissionDate> = {}
): SubmissionDate => ({
  id: 1,
  submissionId: 1,
  kind: 'Other',
  name: 'Copyright form',
  day: '2026-12-30',
  dueAt: null,
  finishOn: more.day ?? '2026-12-30',
  doneOn: null,
  sentBy: null,
  ...more,
})

/** To be answered by Tuesday, December 29, 04:00. */
export const toReply = (more: Partial<Submission> = {}) =>
  submission({
    stage: 'ReviewsOut',
    needs: 'Reply',
    isMyTurn: true,
    dueAt: new Date(2026, 11, 29, 4).getTime(),
    finishOn: '2026-12-28',
    ...more,
  })
