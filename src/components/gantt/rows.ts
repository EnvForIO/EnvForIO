/**
 * Top-level Gantt row tree assembly and collapse filtering.
 *
 * Notable rules:
 * - single-project mode allows viewing an archived project by id
 * - all-app mode skips archived projects and appends active submissions and
 *   dated standalone tasks as collapsible depth-0 groups
 */
import { groupRow, projectRows, taskRow, visibleTopTasks } from './project-rows'
import { buildSubmissionGroupRows } from './submission-rows'
import type { GanttInput, GanttRow } from './types'

const STANDALONE_COLOR = 'var(--data-slate)'

// ---------------------------------------------------------------------------
// Row tree assembly

export function buildGanttRows(input: GanttInput): GanttRow[] {
  const showCompleted = input.showCompleted ?? true
  const labels = input.labels

  if (input.singleProjectId !== undefined) {
    const project = input.projects.find(p => p.id === input.singleProjectId)
    if (!project) return []
    return projectRows(
      project,
      input.modulesByProject.get(project.id) ?? [],
      input.tasksByProject.get(project.id) ?? [],
      input,
      true
    )
  }

  const rows: GanttRow[] = []
  for (const project of input.projects) {
    if (project.isArchived) continue
    rows.push(
      ...projectRows(
        project,
        input.modulesByProject.get(project.id) ?? [],
        input.tasksByProject.get(project.id) ?? [],
        input,
        false
      )
    )
  }

  if (input.showSubmissions !== false && input.submissions) {
    rows.push(
      ...buildSubmissionGroupRows(
        input.submissions,
        input.today,
        showCompleted,
        labels
      )
    )
  }

  if (input.standaloneTasks) {
    const dated = visibleTopTasks(input.standaloneTasks, showCompleted).filter(
      t => t.scheduledDate !== null || t.dueDate !== null
    )
    if (dated.length > 0) {
      const taskRows = dated.map(t =>
        taskRow(t, 'group-standalone', 1, STANDALONE_COLOR, input.today)
      )
      rows.push(
        groupRow(
          'group-standalone',
          null,
          0,
          labels?.standaloneGroup ?? 'Other tasks',
          STANDALONE_COLOR,
          taskRows
        ),
        ...taskRows
      )
    }
  }

  return rows
}

// ---------------------------------------------------------------------------
// Collapse filtering

/** Hides any row whose ancestor is in `collapsed`. */
export function filterVisibleRows(
  rows: GanttRow[],
  collapsed: ReadonlySet<string>
): GanttRow[] {
  if (collapsed.size === 0) return rows
  const parentById = new Map(rows.map(r => [r.id, r.parentId]))
  return rows.filter(row => {
    let cur = row.parentId
    let guard = 0 // protects against malformed cycles
    while (cur !== null && guard < 16) {
      if (collapsed.has(cur)) return false
      cur = parentById.get(cur) ?? null
      guard += 1
    }
    return true
  })
}
