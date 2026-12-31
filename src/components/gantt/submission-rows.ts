/**
 * Submission row and milestone builders for the all-app Gantt timeline.
 *
 * Each submission renders as a single span from `submittedOn` (or its earliest
 * milestone) through its latest milestone — extending to `today` while the
 * submission is still active (`sub.counts`) so in-review bars stay current.
 */
import type { Submission } from '@/lib/tauri-bindings'
import { maxDate, minDate } from './drag'
import type { GanttInput, GanttMilestone, GanttRow } from './types'

const SUBMISSION_COLOR = 'var(--data-violet)'

// ---------------------------------------------------------------------------
// Milestone extraction

export function extractSubmissionMilestones(
  sub: Submission,
  labels: GanttInput['labels']
): GanttMilestone[] {
  const milestones: GanttMilestone[] = []

  if (sub.submittedOn) {
    milestones.push({
      id: `sub-${sub.id}-submitted`,
      date: sub.submittedOn,
      label: labels?.submitted ?? 'Submitted',
      kind: 'submission',
    })
  }

  if (sub.reviewsOn) {
    milestones.push({
      id: `sub-${sub.id}-reviews`,
      date: sub.reviewsOn,
      label: labels?.reviews ?? 'Reviews',
      kind: 'review',
    })
  }

  if (
    sub.decisionFrom &&
    sub.decisionTo &&
    sub.decisionFrom !== sub.decisionTo
  ) {
    milestones.push({
      id: `sub-${sub.id}-decision-from`,
      date: sub.decisionFrom,
      label: labels?.decision ?? 'Decision',
      kind: 'decision',
    })
    milestones.push({
      id: `sub-${sub.id}-decision-to`,
      date: sub.decisionTo,
      label: labels?.decision ?? 'Decision',
      kind: 'decision',
    })
  } else {
    const decisionDate = sub.decisionTo ?? sub.decisionFrom
    if (decisionDate) {
      milestones.push({
        id: `sub-${sub.id}-decision`,
        date: decisionDate,
        label: labels?.decision ?? 'Decision',
        kind: 'decision',
      })
    }
  }

  if (sub.finishOn) {
    milestones.push({
      id: `sub-${sub.id}-finish`,
      date: sub.finishOn,
      label: labels?.deadline ?? 'Deadline',
      kind: 'due',
    })
  }

  for (const d of sub.dates) {
    milestones.push({
      id: `sub-${sub.id}-date-${d.id}`,
      date: d.day,
      label: d.name || labels?.deadline || 'Deadline',
      kind: 'due',
    })
  }

  return milestones
}

// ---------------------------------------------------------------------------
// Submission rows

export function submissionRow(
  sub: Submission,
  today: string,
  labels: GanttInput['labels']
): GanttRow {
  const milestones = extractSubmissionMilestones(sub, labels)
  const startDate =
    sub.submittedOn || minDate(milestones.map(m => m.date)) || null
  const endDate = maxDate([
    sub.submittedOn || null,
    sub.finishOn,
    sub.decisionTo,
    sub.decisionFrom,
    sub.reviewsOn,
    ...sub.dates.map(d => d.day),
    sub.counts ? today : null,
  ])

  return {
    id: `submission-${sub.id}`,
    kind: 'submission',
    parentId: 'group-submissions',
    depth: 1,
    title: sub.title,
    subtitle: sub.venue || undefined,
    color: SUBMISSION_COLOR,
    startDate,
    endDate,
    done: !sub.counts,
    overdue: sub.counts && sub.finishOn !== null && sub.finishOn < today,
    submissionId: sub.id,
    projectId: sub.projectId ?? undefined,
    milestones: milestones.length > 0 ? milestones : undefined,
  }
}

export function buildSubmissionGroupRows(
  submissions: Submission[],
  today: string,
  showCompleted: boolean,
  labels: GanttInput['labels']
): GanttRow[] {
  const active = submissions.filter(
    s =>
      (showCompleted || s.counts) &&
      Boolean(s.counts || s.finishOn || s.submittedOn)
  )
  if (active.length === 0) return []

  const subRows = active.map(s => submissionRow(s, today, labels))
  return [
    {
      id: 'group-submissions',
      kind: 'group',
      parentId: null,
      depth: 0,
      title: labels?.submissionsGroup ?? 'Submissions',
      color: SUBMISSION_COLOR,
      startDate: minDate(subRows.map(r => r.startDate)),
      endDate: maxDate(subRows.map(r => r.endDate)),
      hasChildren: true,
    },
    ...subRows,
  ]
}
