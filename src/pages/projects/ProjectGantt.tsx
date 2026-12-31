/**
 * Project Gantt view: phases and tasks of a single project on an interactive
 * timeline, supporting drag-to-reschedule and edge-resize for tasks and phases.
 *
 * Returns null until `useToday()` resolves so timeline centering never flashes
 * an empty or stale anchor date.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSetModulePhase } from '@/api/projects'
import { toUpdate, useToday, useUpdateTask } from '@/api/tasks'
import { GanttChart } from '@/components/gantt/GanttChart'
import {
  buildGanttRows,
  computeTaskResize,
  computeTaskShift,
  type GanttInput,
  type GanttZoom,
} from '@/components/gantt/model'
import type { Module, Project, Task } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'

// ---------------------------------------------------------------------------
// Types

interface ProjectGanttProps {
  project: Project
  modules: Module[]
  tasks: Task[]
}

// ---------------------------------------------------------------------------
// Component

export function ProjectGantt({ project, modules, tasks }: ProjectGanttProps) {
  const { t } = useTranslation()
  const today = useToday()
  const selectedTaskId = useUIStore(state => state.selectedTaskId)
  const [zoom, setZoom] = useState<GanttZoom>('month')
  const [showCompleted, setShowCompleted] = useState(false)
  const updateTask = useUpdateTask()
  const setModulePhase = useSetModulePhase()

  if (!today) return null

  const modulesByProject = new Map<number, Module[]>([[project.id, modules]])
  const tasksByProject = new Map<number, Task[]>([[project.id, tasks]])
  const moduleById = new Map(modules.map(m => [m.id, m]))
  const taskById = new Map(tasks.map(task => [task.id, task]))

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
    projects: [project],
    modulesByProject,
    tasksByProject,
    singleProjectId: project.id,
    showCompleted,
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
      selectedTaskId={selectedTaskId}
      showCompleted={showCompleted}
      onShowCompletedChange={setShowCompleted}
      hideSubmissionsToggle
      onSelectTask={id => useUIStore.getState().selectTask(id)}
      onMoveTask={handleMoveTask}
      onResizeTask={handleResizeTask}
      onResizePhase={handleResizePhase}
      emptyMessage={t('gantt.emptyProject')}
    />
  )
}
