/**
 * Calendar Gantt view: all non-archived projects (with their phases and tasks),
 * active submissions, and standalone tasks on one interactive timeline.
 *
 * Fetches per-project modules and tasks via `useQueries` and bridges Gantt
 * drag/resize callbacks back to TanStack Query mutations.
 */
import { useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { projectKeys, useProjects, useSetModulePhase } from '@/api/projects'
import { useSubmissions } from '@/api/submissions'
import { toUpdate, useFilteredTasks, useUpdateTask } from '@/api/tasks'
import { GanttChart } from '@/components/gantt/GanttChart'
import {
  buildGanttRows,
  computeTaskResize,
  computeTaskShift,
  type GanttInput,
  type GanttZoom,
} from '@/components/gantt/model'
import {
  commands,
  unwrapResult,
  type Module,
  type Task,
} from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'

// ---------------------------------------------------------------------------
// Types

interface CalendarGanttProps {
  today: string
  focusDate?: string | null
}

// ---------------------------------------------------------------------------
// Component

export function CalendarGantt({ today, focusDate }: CalendarGanttProps) {
  const { t } = useTranslation()
  const selectedTaskId = useUIStore(state => state.selectedTaskId)
  const [zoom, setZoom] = useState<GanttZoom>('month')
  const [showCompleted, setShowCompleted] = useState(false)
  const [showSubmissions, setShowSubmissions] = useState(true)

  const { data: projects = [] } = useProjects()
  const activeProjects = projects.filter(p => !p.isArchived)
  const { data: submissions = [] } = useSubmissions()
  const { data: standaloneTasks = [] } = useFilteredTasks('All', 0)

  const moduleQueries = useQueries({
    queries: activeProjects.map(p => ({
      queryKey: projectKeys.modules(p.id),
      queryFn: async () => unwrapResult(await commands.listModules(p.id)),
    })),
  })

  const taskQueries = useQueries({
    queries: activeProjects.map(p => ({
      queryKey: projectKeys.tasks(p.id),
      queryFn: async () => unwrapResult(await commands.listProjectTasks(p.id)),
    })),
  })

  const updateTask = useUpdateTask()
  const setModulePhase = useSetModulePhase()

  const modulesByProject = new Map<number, Module[]>()
  const moduleById = new Map<number, Module>()
  const tasksByProject = new Map<number, Task[]>()
  const taskById = new Map<number, Task>()

  activeProjects.forEach((p, idx) => {
    const mods = moduleQueries[idx]?.data ?? []
    modulesByProject.set(p.id, mods)
    for (const mod of mods) moduleById.set(mod.id, mod)

    const pTasks = taskQueries[idx]?.data ?? []
    tasksByProject.set(p.id, pTasks)
    for (const task of pTasks) taskById.set(task.id, task)
  })
  for (const task of standaloneTasks) taskById.set(task.id, task)

  const labels: GanttInput['labels'] = {
    submissionsGroup: t('gantt.submissionsGroup'),
    standaloneGroup: t('gantt.standaloneGroup'),
    ungrouped: t('gantt.ungrouped'),
    deadline: t('gantt.deadline'),
    submitted: t('gantt.submitted'),
    reviews: t('gantt.reviews'),
    decision: t('gantt.decision'),
  }

  const rows = buildGanttRows({
    today,
    projects: activeProjects,
    modulesByProject,
    tasksByProject,
    standaloneTasks,
    submissions,
    showCompleted,
    showSubmissions,
    labels,
  })

  const handleMoveTask = (taskId: number, deltaDays: number) => {
    const task = taskById.get(taskId)
    if (!task) return
    const change = computeTaskShift(task, deltaDays)
    updateTask.mutate({ id: taskId, update: { ...toUpdate(task), ...change } })
  }

  const handleResizeTask = (
    taskId: number,
    edge: 'start' | 'end',
    newDate: string
  ) => {
    const task = taskById.get(taskId)
    if (!task) return
    const change = computeTaskResize(task, edge, newDate)
    updateTask.mutate({ id: taskId, update: { ...toUpdate(task), ...change } })
  }

  const handleResizePhase = (moduleId: number, newEndDate: string) => {
    const mod = moduleById.get(moduleId)
    if (!mod) return
    const budget = mod.budgetMinutes !== null ? String(mod.budgetMinutes) : null
    setModulePhase.mutate({ id: moduleId, endDate: newEndDate, budget })
  }

  return (
    <GanttChart
      rows={rows}
      today={today}
      zoom={zoom}
      onZoomChange={setZoom}
      focusDate={focusDate}
      selectedTaskId={selectedTaskId}
      showCompleted={showCompleted}
      onShowCompletedChange={setShowCompleted}
      showSubmissions={showSubmissions}
      onShowSubmissionsChange={setShowSubmissions}
      onSelectTask={id => useUIStore.getState().selectTask(id)}
      onOpenProject={id => useUIStore.getState().selectProject(id)}
      onOpenSubmission={id => useUIStore.getState().openSubmission(id)}
      onMoveTask={handleMoveTask}
      onResizeTask={handleResizeTask}
      onResizePhase={handleResizePhase}
      emptyMessage={t('gantt.empty')}
    />
  )
}
