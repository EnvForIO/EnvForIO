/**
 * Project, phase (module) and task row builders for the Gantt timeline.
 *
 * Notable rules:
 * - only top-level tasks (`parentId === null`) become rows; subtasks stay nested
 * - dated phases chain from `prevDatedEnd + 1` in `sortOrder`, falling back to
 *   `project.startDate`, earliest task, or `endDate - 7`, clamped to `<= endDate`
 * - single-project mode wraps ungrouped tasks in a collapsible group at depth 1;
 *   all-app mode places them directly under the project row at depth 1
 */
import type { Module, Project, Task } from '@/lib/tauri-bindings'
import { addDaysIso, maxDate, minDate } from './drag'
import type { GanttInput, GanttMilestone, GanttRow } from './types'

const DEFAULT_PHASE_DAYS = 7 // fallback span when a dated phase has no earlier anchor

// ---------------------------------------------------------------------------
// Task and group row helpers

export function visibleTopTasks(tasks: Task[], showCompleted: boolean): Task[] {
  return tasks.filter(
    t => t.parentId === null && (showCompleted || t.doneAt === null)
  )
}

function rowDates(rows: GanttRow[]): (string | null)[] {
  return rows.flatMap(r => [r.startDate, r.endDate])
}

export function groupRow(
  id: string,
  parentId: string | null,
  depth: 0 | 1,
  title: string,
  color: string,
  children: GanttRow[],
  projectId?: number
): GanttRow {
  const dates = rowDates(children)
  return {
    id,
    kind: 'group',
    parentId,
    depth,
    title,
    color,
    startDate: minDate(dates),
    endDate: maxDate(dates),
    hasChildren: true,
    projectId,
  }
}

export function taskRow(
  task: Task,
  parentId: string,
  depth: 1 | 2,
  color: string,
  today: string
): GanttRow {
  const { scheduledDate: scheduled, dueDate: due } = task
  const startDate =
    scheduled && due ? (scheduled <= due ? scheduled : due) : (scheduled ?? due)
  const endDate =
    scheduled && due ? (scheduled <= due ? due : scheduled) : startDate
  const done = task.doneAt !== null

  return {
    id: `task-${task.id}`,
    kind: 'task',
    parentId,
    depth,
    title: task.title,
    color,
    startDate,
    endDate,
    done,
    overdue: !done && due !== null && due < today,
    projectId: task.projectId ?? undefined,
    moduleId: task.moduleId ?? undefined,
    taskId: task.id,
    draggable: startDate !== null,
    resizableEnd: startDate !== null,
    taskHasScheduled: scheduled !== null,
    taskHasDue: due !== null,
  }
}

// ---------------------------------------------------------------------------
// Phase and project builders

function buildPhaseRows(
  project: Project,
  projectRowId: string,
  sortedModules: Module[],
  tasksByModule: Map<number, Task[]>,
  today: string
): { rows: GanttRow[]; dates: (string | null)[] } {
  const rows: GanttRow[] = []
  const dates: (string | null)[] = []
  let prevDatedEnd: string | null = null

  for (const mod of sortedModules) {
    const modTasks = tasksByModule.get(mod.id) ?? []
    const phaseId = `phase-${mod.id}`
    const modTaskRows = modTasks.map(t =>
      taskRow(t, phaseId, 2, project.color, today)
    )
    const modTaskDates = rowDates(modTaskRows)
    const earliestTask = minDate(modTaskDates)

    let startDate = earliestTask
    let endDate = maxDate(modTaskDates)
    if (mod.endDate !== null) {
      const rawStart =
        prevDatedEnd !== null
          ? addDaysIso(prevDatedEnd, 1)
          : (project.startDate ??
            earliestTask ??
            addDaysIso(mod.endDate, -DEFAULT_PHASE_DAYS))
      startDate = rawStart <= mod.endDate ? rawStart : mod.endDate
      endDate = mod.endDate
      prevDatedEnd = mod.endDate
    }

    const doneCount = modTasks.filter(t => t.doneAt !== null).length
    const done = modTasks.length > 0 && doneCount === modTasks.length
    rows.push(
      {
        id: phaseId,
        kind: 'phase',
        parentId: projectRowId,
        depth: 1,
        title: mod.name,
        color: project.color,
        startDate,
        endDate,
        progress: modTasks.length > 0 ? doneCount / modTasks.length : null,
        done,
        overdue: !done && endDate !== null && endDate < today,
        hasChildren: modTaskRows.length > 0,
        projectId: project.id,
        moduleId: mod.id,
        resizableEnd: true,
      },
      ...modTaskRows
    )
    dates.push(startDate, endDate, ...modTaskDates)
  }

  return { rows, dates }
}

export function projectRows(
  project: Project,
  modules: Module[],
  tasks: Task[],
  input: GanttInput,
  singleProject: boolean
): GanttRow[] {
  const projectRowId = `project-${project.id}`
  const topTasks = visibleTopTasks(tasks, input.showCompleted ?? true)
  const sortedModules = [...modules].sort((a, b) => a.sortOrder - b.sortOrder)
  const moduleIds = new Set(sortedModules.map(m => m.id))

  const tasksByModule = new Map<number, Task[]>()
  const ungroupedTasks: Task[] = []
  for (const task of topTasks) {
    if (task.moduleId !== null && moduleIds.has(task.moduleId)) {
      const list = tasksByModule.get(task.moduleId) ?? []
      list.push(task)
      tasksByModule.set(task.moduleId, list)
    } else {
      ungroupedTasks.push(task)
    }
  }

  const phases = buildPhaseRows(
    project,
    projectRowId,
    sortedModules,
    tasksByModule,
    input.today
  )
  const childRows = [...phases.rows]
  const allChildDates = [...phases.dates]

  if (ungroupedTasks.length > 0) {
    const parent = singleProject ? `${projectRowId}-ungrouped` : projectRowId
    const depth = singleProject ? 2 : 1
    const ungroupedRows = ungroupedTasks.map(t =>
      taskRow(t, parent, depth, project.color, input.today)
    )
    if (singleProject) {
      childRows.push(
        groupRow(
          parent,
          projectRowId,
          1,
          input.labels?.ungrouped ?? 'Ungrouped',
          project.color,
          ungroupedRows,
          project.id
        )
      )
    }
    childRows.push(...ungroupedRows)
    allChildDates.push(...rowDates(ungroupedRows))
  }

  const startDate =
    project.startDate ??
    minDate(allChildDates) ??
    project.planDate ??
    project.deadline ??
    null
  const endDate =
    project.planDate ??
    project.deadline ??
    maxDate(allChildDates) ??
    startDate ??
    null

  const hasBuffer = Boolean(
    project.planDate &&
    project.deadline &&
    project.bufferDays > 0 &&
    project.planDate < project.deadline
  )
  const milestones: GanttMilestone[] | undefined =
    hasBuffer && project.deadline
      ? [
          {
            id: `${projectRowId}-deadline`,
            date: project.deadline,
            label: input.labels?.deadline ?? 'Deadline',
            kind: 'deadline',
            color: project.color,
          },
        ]
      : undefined

  const done = project.taskCount > 0 && project.doneCount >= project.taskCount
  return [
    {
      id: projectRowId,
      kind: 'project',
      parentId: null,
      depth: 0,
      title: project.name,
      color: project.color,
      startDate,
      endDate,
      bufferStart: hasBuffer ? project.planDate : null,
      bufferEnd: hasBuffer ? project.deadline : null,
      progress:
        project.taskCount > 0 ? project.doneCount / project.taskCount : null,
      done,
      overdue:
        !done && project.deadline !== null && project.deadline < input.today,
      hasChildren: childRows.length > 0,
      projectId: project.id,
      milestones,
    },
    ...childRows,
  ]
}
