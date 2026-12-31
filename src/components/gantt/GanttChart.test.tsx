import { describe, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import i18n from '@/i18n/config'
import { render, screen } from '@/test/test-utils'
import { GanttChart } from './GanttChart'
import type { GanttRow } from './model'

const TODAY = '2026-05-10'

const SAMPLE_ROWS: GanttRow[] = [
  {
    id: 'project-1',
    kind: 'project',
    parentId: null,
    depth: 0,
    title: 'ICML Paper',
    color: 'var(--data-blue)',
    startDate: '2026-05-01',
    endDate: '2026-05-20',
    bufferStart: '2026-05-20',
    bufferEnd: '2026-05-25',
    progress: 0.5,
    hasChildren: true,
    projectId: 1,
    milestones: [
      {
        id: 'project-1-deadline',
        date: '2026-05-25',
        label: 'Deadline',
        kind: 'deadline',
      },
    ],
  },
  {
    id: 'phase-10',
    kind: 'phase',
    parentId: 'project-1',
    depth: 1,
    title: 'Experiments',
    color: 'var(--data-blue)',
    startDate: '2026-05-01',
    endDate: '2026-05-14',
    progress: 0.5,
    hasChildren: true,
    projectId: 1,
    moduleId: 10,
    resizableEnd: true,
  },
  {
    id: 'task-101',
    kind: 'task',
    parentId: 'phase-10',
    depth: 2,
    title: 'Run ablations',
    color: 'var(--data-blue)',
    startDate: '2026-05-05',
    endDate: '2026-05-12',
    done: false,
    overdue: false,
    projectId: 1,
    moduleId: 10,
    taskId: 101,
    draggable: true,
    resizableEnd: true,
  },
  {
    id: 'task-102',
    kind: 'task',
    parentId: 'phase-10',
    depth: 2,
    title: 'Draft appendix',
    color: 'var(--data-blue)',
    startDate: null,
    endDate: null,
    done: false,
    overdue: false,
    projectId: 1,
    moduleId: 10,
    taskId: 102,
    draggable: false,
  },
  {
    id: 'group-submissions',
    kind: 'group',
    parentId: null,
    depth: 0,
    title: 'Submissions',
    color: 'var(--data-violet)',
    startDate: '2026-05-02',
    endDate: '2026-05-28',
    hasChildren: true,
  },
  {
    id: 'submission-7',
    kind: 'submission',
    parentId: 'group-submissions',
    depth: 1,
    title: 'NeurIPS 2026',
    subtitle: 'NeurIPS',
    color: 'var(--data-violet)',
    startDate: '2026-05-02',
    endDate: '2026-05-28',
    submissionId: 7,
    milestones: [
      {
        id: 'sub-7-submitted',
        date: '2026-05-02',
        label: 'Submitted',
        kind: 'submission',
      },
      {
        id: 'sub-7-reviews',
        date: '2026-05-28',
        label: 'Reviews',
        kind: 'review',
      },
    ],
  },
]

describe('GanttChart', () => {
  it('renders projects, phases, tasks, undated rows, and submissions', () => {
    render(
      <GanttChart
        rows={SAMPLE_ROWS}
        today={TODAY}
        zoom="week"
        onZoomChange={vi.fn()}
        showCompleted={true}
        onShowCompletedChange={vi.fn()}
        showSubmissions={true}
        onShowSubmissionsChange={vi.fn()}
      />
    )

    expect(screen.getByText('ICML Paper')).toBeInTheDocument()
    expect(screen.getAllByText('Experiments').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('Run ablations').length).toBeGreaterThanOrEqual(
      1
    )
    expect(screen.getByText('Draft appendix')).toBeInTheDocument()
    expect(screen.getByText(i18n.t('gantt.undated'))).toBeInTheDocument()
    expect(screen.getByText('NeurIPS 2026')).toBeInTheDocument()
  })

  it('collapses and expands a parent row to hide and restore children', async () => {
    const user = userEvent.setup()
    render(
      <GanttChart
        rows={SAMPLE_ROWS}
        today={TODAY}
        zoom="month"
        onZoomChange={vi.fn()}
        showCompleted={true}
        onShowCompletedChange={vi.fn()}
      />
    )

    expect(screen.getByText('Draft appendix')).toBeInTheDocument()

    // Collapse the top-level project row (first collapse button)
    const collapseButtons = screen.getAllByRole('button', {
      name: i18n.t('gantt.collapse'),
    })
    const firstCollapse = collapseButtons[0]
    expect(firstCollapse).toBeDefined()
    if (firstCollapse) await user.click(firstCollapse)

    expect(screen.queryByText('Experiments')).not.toBeInTheDocument()
    expect(screen.queryByText('Draft appendix')).not.toBeInTheDocument()
    // Sibling top-level group stays visible
    expect(screen.getByText('NeurIPS 2026')).toBeInTheDocument()

    // Expand back
    const expandButton = screen.getByRole('button', {
      name: i18n.t('gantt.expand'),
    })
    await user.click(expandButton)
    expect(screen.getByText('Draft appendix')).toBeInTheDocument()
  })

  it('calls onSelectTask, onOpenProject, and onOpenSubmission on click', async () => {
    const user = userEvent.setup()
    const onSelectTask = vi.fn()
    const onOpenProject = vi.fn()
    const onOpenSubmission = vi.fn()

    render(
      <GanttChart
        rows={SAMPLE_ROWS}
        today={TODAY}
        zoom="week"
        onZoomChange={vi.fn()}
        showCompleted={true}
        onShowCompletedChange={vi.fn()}
        selectedTaskId={101}
        onSelectTask={onSelectTask}
        onOpenProject={onOpenProject}
        onOpenSubmission={onOpenSubmission}
      />
    )

    await user.click(screen.getByTestId('gantt-task-bar-101'))
    expect(onSelectTask).toHaveBeenCalledWith(101)

    await user.click(screen.getByRole('button', { name: 'ICML Paper' }))
    expect(onOpenProject).toHaveBeenCalledWith(1)

    await user.click(screen.getByRole('button', { name: 'NeurIPS 2026' }))
    expect(onOpenSubmission).toHaveBeenCalledWith(7)
  })

  it('calls onZoomChange when switching zoom and toggles filter pills', async () => {
    const user = userEvent.setup()
    const onZoomChange = vi.fn()
    const onShowCompletedChange = vi.fn()
    const onShowSubmissionsChange = vi.fn()

    render(
      <GanttChart
        rows={SAMPLE_ROWS}
        today={TODAY}
        zoom="week"
        onZoomChange={onZoomChange}
        showCompleted={true}
        onShowCompletedChange={onShowCompletedChange}
        showSubmissions={true}
        onShowSubmissionsChange={onShowSubmissionsChange}
      />
    )

    await user.click(
      screen.getByRole('radio', { name: i18n.t('gantt.zoom.quarter') })
    )
    expect(onZoomChange).toHaveBeenCalledWith('quarter')

    await user.click(
      screen.getByRole('button', { name: i18n.t('gantt.showDone') })
    )
    expect(onShowCompletedChange).toHaveBeenCalledWith(false)

    await user.click(
      screen.getByRole('button', {
        name: i18n.t('gantt.showSubmissions'),
        pressed: true,
      })
    )
    expect(onShowSubmissionsChange).toHaveBeenCalledWith(false)
  })

  it('renders empty state when rows is empty and hides submissions toggle when requested', () => {
    render(
      <GanttChart
        rows={[]}
        today={TODAY}
        zoom="month"
        onZoomChange={vi.fn()}
        showCompleted={false}
        onShowCompletedChange={vi.fn()}
        showSubmissions={false}
        onShowSubmissionsChange={vi.fn()}
        hideSubmissionsToggle={true}
        emptyMessage="Nothing scheduled yet"
      />
    )

    expect(screen.getByText('Nothing scheduled yet')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: i18n.t('gantt.showSubmissions') })
    ).not.toBeInTheDocument()
  })
})
