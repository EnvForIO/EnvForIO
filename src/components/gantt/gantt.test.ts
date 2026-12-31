import { describe, expect, it } from 'vitest'
import type { Module, Project, Submission, Task } from '@/lib/tauri-bindings'
import {
  barRect,
  buildHeaderTicks,
  computeTimelineRange,
  dateToX,
  dayWidthFor,
  deltaPxToDays,
  shiftDate,
} from './layout'
import {
  buildGanttRows,
  computeTaskResize,
  computeTaskShift,
  filterVisibleRows,
} from './model'

const TODAY = '2026-06-15'

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: 1,
    name: 'NeurIPS Paper',
    color: '#3b82f6',
    template: 'conference',
    startDate: '2026-06-01',
    deadline: '2026-07-10',
    bufferDays: 0,
    planDate: null,
    isArchived: false,
    sortOrder: 0,
    taskCount: 4,
    doneCount: 1,
    estimateMinutes: 240,
    doneEstimateMinutes: 60,
    ...overrides,
  }
}

function makeModule(overrides: Partial<Module> = {}): Module {
  return {
    id: 10,
    projectId: 1,
    name: 'Experiments',
    sortOrder: 0,
    endDate: '2026-06-20',
    budgetMinutes: null,
    ...overrides,
  }
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 100,
    title: 'Run baseline',
    note: '',
    isImportant: false,
    isPinned: false,
    dueDate: null,
    doneAt: null,
    sortOrder: 0,
    projectId: 1,
    moduleId: null,
    estimateMinutes: null,
    actualMinutes: null,
    scheduledDate: '2026-06-10',
    startTime: null,
    endTime: null,
    parentId: null,
    parentTitle: null,
    subtaskCount: 0,
    subtasksDone: 0,
    createdAt: '2026-06-01T00:00:00Z',
    ideaId: null,
    startedAt: null,
    ...overrides,
  }
}

function makeSubmission(overrides: Partial<Submission> = {}): Submission {
  return {
    id: 50,
    title: 'Fast Attention',
    venue: 'ICML 2026',
    kind: 'Conference',
    publisher: '',
    number: '',
    site: '',
    idea: null,
    projectId: null,
    previous: null,
    next: null,
    author: 'First',
    isCorresponding: true,
    submittedOn: '2026-05-01',
    stage: 'InReview',
    stageSince: '2026-05-05',
    round: 1,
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
    reviewsOn: '2026-06-25',
    decisionFrom: '2026-07-10',
    decisionTo: '2026-07-15',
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
    ...overrides,
  }
}

describe('phase start calculation', () => {
  it('chains dated phases by sortOrder and falls back cleanly', () => {
    const project = makeProject({ startDate: '2026-06-01' })
    const modules = [
      makeModule({
        id: 2,
        name: 'Writing',
        sortOrder: 2,
        endDate: '2026-06-30',
      }),
      makeModule({
        id: 1,
        name: 'Experiments',
        sortOrder: 1,
        endDate: '2026-06-20',
      }),
      makeModule({ id: 3, name: 'Backlog', sortOrder: 3, endDate: null }),
    ]
    const tasks = [
      makeTask({
        id: 1,
        moduleId: 3,
        scheduledDate: '2026-06-12',
        dueDate: '2026-06-18',
      }),
    ]

    const rows = buildGanttRows({
      today: TODAY,
      projects: [project],
      modulesByProject: new Map([[1, modules]]),
      tasksByProject: new Map([[1, tasks]]),
      singleProjectId: 1,
    })

    const phases = rows.filter(r => r.kind === 'phase')
    expect(phases.map(p => [p.title, p.startDate, p.endDate])).toEqual([
      ['Experiments', '2026-06-01', '2026-06-20'],
      ['Writing', '2026-06-21', '2026-06-30'],
      ['Backlog', '2026-06-12', '2026-06-18'],
    ])
    expect(phases.every(p => p.resizableEnd === true)).toBe(true)
  })

  it('uses earliest task or endDate - 7 when project has no startDate and clamps start <= end', () => {
    const project = makeProject({ startDate: null })
    const modules = [
      makeModule({ id: 1, name: 'P1', sortOrder: 0, endDate: '2026-06-20' }),
      makeModule({ id: 2, name: 'P2', sortOrder: 1, endDate: '2026-06-18' }),
    ]

    const rows = buildGanttRows({
      today: TODAY,
      projects: [project],
      modulesByProject: new Map([[1, modules]]),
      tasksByProject: new Map([[1, []]]),
      singleProjectId: 1,
    })

    const phases = rows.filter(r => r.kind === 'phase')
    expect(phases[0]?.startDate).toBe('2026-06-13')
    expect(phases[0]?.endDate).toBe('2026-06-20')
    // Previous end was 2026-06-20 -> raw start 2026-06-21 clamped to 2026-06-18
    expect(phases[1]?.startDate).toBe('2026-06-18')
    expect(phases[1]?.endDate).toBe('2026-06-18')
  })
})

describe('project buffer zone and progress', () => {
  it('sets bufferStart/bufferEnd and adds a deadline milestone when bufferDays > 0', () => {
    const project = makeProject({
      startDate: '2026-06-01',
      planDate: '2026-07-03',
      deadline: '2026-07-10',
      bufferDays: 7,
      taskCount: 5,
      doneCount: 2,
    })

    const [projRow] = buildGanttRows({
      today: TODAY,
      projects: [project],
      modulesByProject: new Map(),
      tasksByProject: new Map(),
      labels: { deadline: 'Hard deadline' },
    })

    expect(projRow?.startDate).toBe('2026-06-01')
    expect(projRow?.endDate).toBe('2026-07-03')
    expect(projRow?.bufferStart).toBe('2026-07-03')
    expect(projRow?.bufferEnd).toBe('2026-07-10')
    expect(projRow?.progress).toBeCloseTo(0.4)
    expect(projRow?.milestones).toEqual([
      {
        id: 'project-1-deadline',
        date: '2026-07-10',
        label: 'Hard deadline',
        kind: 'deadline',
        color: '#3b82f6',
      },
    ])
  })
})

describe('single-project vs all-app mode', () => {
  it('groups ungrouped tasks under an ungrouped header in single-project mode and allows archived project', () => {
    const archived = makeProject({ id: 2, name: 'Archived', isArchived: true })
    const tasks = [
      makeTask({ id: 1, projectId: 2, moduleId: null, title: 'Loose task' }),
      makeTask({ id: 2, projectId: 2, parentId: 1, title: 'Subtask hidden' }),
      makeTask({
        id: 3,
        projectId: 2,
        moduleId: null,
        title: 'Done task',
        doneAt: '2026-06-10T00:00:00Z',
      }),
    ]

    const rows = buildGanttRows({
      today: TODAY,
      projects: [archived],
      modulesByProject: new Map(),
      tasksByProject: new Map([[2, tasks]]),
      singleProjectId: 2,
      showCompleted: false,
      labels: { ungrouped: 'No phase' },
    })

    expect(rows.map(r => [r.kind, r.depth, r.title])).toEqual([
      ['project', 0, 'Archived'],
      ['group', 1, 'No phase'],
      ['task', 2, 'Loose task'],
    ])
  })

  it('filters archived projects, places ungrouped tasks at depth 1, and appends submissions and standalone tasks in all-app mode', () => {
    const active = makeProject({ id: 1, name: 'Active' })
    const archived = makeProject({ id: 2, name: 'Archived', isArchived: true })
    const projectTask = makeTask({
      id: 11,
      projectId: 1,
      moduleId: null,
      title: 'Ungrouped',
      scheduledDate: '2026-06-10',
      dueDate: '2026-06-12',
    })
    const standaloneDated = makeTask({
      id: 21,
      projectId: null,
      title: 'Tax form',
      scheduledDate: null,
      dueDate: '2026-06-14',
    })
    const standaloneUndated = makeTask({
      id: 22,
      projectId: null,
      title: 'Someday',
      scheduledDate: null,
      dueDate: null,
    })

    const rows = buildGanttRows({
      today: TODAY,
      projects: [active, archived],
      modulesByProject: new Map(),
      tasksByProject: new Map([[1, [projectTask]]]),
      submissions: [makeSubmission()],
      standaloneTasks: [standaloneDated, standaloneUndated],
    })

    expect(rows.map(r => [r.kind, r.depth, r.title])).toEqual([
      ['project', 0, 'Active'],
      ['task', 1, 'Ungrouped'],
      ['group', 0, 'Submissions'],
      ['submission', 1, 'Fast Attention'],
      ['group', 0, 'Other tasks'],
      ['task', 1, 'Tax form'],
    ])

    const overdueStandalone = rows.find(r => r.taskId === 21)
    expect(overdueStandalone?.overdue).toBe(true)
    expect(overdueStandalone?.taskHasScheduled).toBe(false)
    expect(overdueStandalone?.taskHasDue).toBe(true)
  })
})

describe('submission milestones and span', () => {
  it('computes span across submittedOn, reviews, decision range, finishOn, custom dates and today', () => {
    const sub = makeSubmission({
      submittedOn: '2026-05-01',
      reviewsOn: '2026-06-10',
      decisionFrom: '2026-07-01',
      decisionTo: '2026-07-05',
      finishOn: '2026-06-20',
      dates: [
        {
          id: 7,
          submissionId: 50,
          kind: 'Reply',
          name: 'Rebuttal due',
          day: '2026-06-18',
          dueAt: null,
          finishOn: '2026-06-18',
          doneOn: null,
          sentBy: null,
        },
      ],
    })

    const rows = buildGanttRows({
      today: TODAY,
      projects: [],
      modulesByProject: new Map(),
      tasksByProject: new Map(),
      submissions: [sub],
    })

    const subRow = rows.find(r => r.kind === 'submission')
    expect(subRow?.startDate).toBe('2026-05-01')
    expect(subRow?.endDate).toBe('2026-07-05')
    expect(subRow?.milestones?.map(m => [m.kind, m.date, m.label])).toEqual([
      ['submission', '2026-05-01', 'Submitted'],
      ['review', '2026-06-10', 'Reviews'],
      ['decision', '2026-07-01', 'Decision'],
      ['decision', '2026-07-05', 'Decision'],
      ['due', '2026-06-20', 'Deadline'],
      ['due', '2026-06-18', 'Rebuttal due'],
    ])
  })
})

describe('collapse filtering', () => {
  it('hides descendants at every depth when an ancestor is collapsed', () => {
    const project = makeProject({ id: 1 })
    const mod = makeModule({ id: 10, projectId: 1 })
    const task = makeTask({ id: 100, projectId: 1, moduleId: 10 })

    const rows = buildGanttRows({
      today: TODAY,
      projects: [project],
      modulesByProject: new Map([[1, [mod]]]),
      tasksByProject: new Map([[1, [task]]]),
    })

    expect(
      filterVisibleRows(rows, new Set(['phase-10'])).map(r => r.id)
    ).toEqual(['project-1', 'phase-10'])

    expect(
      filterVisibleRows(rows, new Set(['project-1'])).map(r => r.id)
    ).toEqual(['project-1'])
  })
})

describe('timeline layout and geometry', () => {
  it('enforces minimum spans and computes barRect and header ticks', () => {
    const range = computeTimelineRange([], TODAY, 'week')
    expect(range.from).toBe('2026-06-01')
    expect(range.days).toBeGreaterThanOrEqual(42)

    const monthRange = computeTimelineRange([], TODAY, 'month')
    expect(monthRange.days).toBeGreaterThanOrEqual(90)

    const quarterRange = computeTimelineRange([], TODAY, 'quarter')
    expect(quarterRange.days).toBeGreaterThanOrEqual(180)

    const dayW = dayWidthFor('week')
    expect(dayW).toBe(36)
    expect(dayWidthFor('month')).toBe(16)
    expect(dayWidthFor('quarter')).toBe(7)

    const rect = barRect('2026-06-05', '2026-06-07', range, dayW)
    expect(rect.left).toBe(dateToX('2026-06-05', range, dayW))
    expect(rect.left).toBe(4 * dayW)
    expect(rect.width).toBe(3 * dayW)

    expect(deltaPxToDays(54, 36)).toBe(2)
    expect(deltaPxToDays(-18, 36)).toBe(0)
    expect(shiftDate('2026-06-30', 2)).toBe('2026-07-02')

    const { months, ticks } = buildHeaderTicks(range, 'week', TODAY)
    expect(months.length).toBeGreaterThanOrEqual(2)
    expect(ticks.length).toBe(range.days)
    expect(ticks.filter(t => t.isToday)).toHaveLength(1)
    expect(ticks.some(t => t.isWeekend)).toBe(true)

    const monthHeader = buildHeaderTicks(monthRange, 'month', TODAY)
    expect(monthHeader.ticks.length).toBeGreaterThan(0)
    expect(monthHeader.ticks.filter(t => t.isToday)).toHaveLength(1)

    const quarterHeader = buildHeaderTicks(quarterRange, 'quarter', TODAY)
    expect(quarterHeader.ticks.length).toBeGreaterThan(0)
    expect(quarterHeader.ticks.filter(t => t.isToday)).toHaveLength(1)
  })
})

describe('task shift and resize clamping', () => {
  it('shifts scheduled and due dates together while preserving nulls', () => {
    expect(
      computeTaskShift(
        { scheduledDate: '2026-06-10', dueDate: '2026-06-15' },
        3
      )
    ).toEqual({ scheduledDate: '2026-06-13', dueDate: '2026-06-18' })

    expect(
      computeTaskShift({ scheduledDate: '2026-06-10', dueDate: null }, -5)
    ).toEqual({ scheduledDate: '2026-06-05', dueDate: null })
  })

  it('clamps start and end edges so start never passes end', () => {
    const span = { scheduledDate: '2026-06-10', dueDate: '2026-06-15' }
    expect(computeTaskResize(span, 'start', '2026-06-20')).toEqual({
      scheduledDate: '2026-06-15',
      dueDate: '2026-06-15',
    })
    expect(computeTaskResize(span, 'end', '2026-06-05')).toEqual({
      scheduledDate: '2026-06-10',
      dueDate: '2026-06-10',
    })
    expect(computeTaskResize(span, 'end', '2026-06-22')).toEqual({
      scheduledDate: '2026-06-10',
      dueDate: '2026-06-22',
    })

    // Single-date task stretched forward creates a dueDate
    expect(
      computeTaskResize(
        { scheduledDate: '2026-06-10', dueDate: null },
        'end',
        '2026-06-14'
      )
    ).toEqual({ scheduledDate: '2026-06-10', dueDate: '2026-06-14' })

    // Undated task stays undated
    expect(
      computeTaskResize(
        { scheduledDate: null, dueDate: null },
        'end',
        '2026-06-14'
      )
    ).toEqual({ scheduledDate: null, dueDate: null })
  })
})
