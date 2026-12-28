/**
 * The small line under a task's title, for what the columns and the list do
 * not say: its project, its parent, My Day, its time slot and its subtasks.
 */
import { useTranslation } from 'react-i18next'
import { CornerDownRightIcon, ListTreeIcon, SunIcon } from 'lucide-react'
import { useProjects } from '@/api/projects'
import type { Task } from '@/lib/tauri-bindings'

export interface MetaShows {
  /** Not on the project's own page. */
  project: boolean
  /** Not under its parent. */
  parent: boolean
  /** Planned for today, and this is not My Day. */
  myDay: boolean
}

export function TaskRowMeta({ task, shows }: { task: Task; shows: MetaShows }) {
  const { t } = useTranslation()
  const { data: projects } = useProjects()
  const project = shows.project
    ? projects?.find(p => p.id === task.projectId)
    : undefined

  const parts = [
    project && (
      <span key="project" className="flex min-w-0 items-center gap-1.5">
        <span
          className="size-2 shrink-0 rounded-full"
          style={{ background: project.color }}
        />
        <span className="truncate">{project.name}</span>
      </span>
    ),
    task.parentTitle !== null && shows.parent && (
      <span key="parent" className="flex min-w-0 items-center gap-1">
        <CornerDownRightIcon className="size-3 shrink-0" />
        <span className="truncate">{task.parentTitle}</span>
      </span>
    ),
    shows.myDay && (
      <span key="day" className="flex shrink-0 items-center gap-1">
        <SunIcon className="size-3" /> {t('tasks.myDay')}
      </span>
    ),
    task.startTime !== null && (
      <span key="time" className="shrink-0 tabular-nums">
        {task.endTime
          ? t('date.range', { from: task.startTime, to: task.endTime })
          : task.startTime}
      </span>
    ),
    task.subtaskCount > 0 && (
      <span key="subtasks" className="flex shrink-0 items-center gap-1">
        <ListTreeIcon className="size-3" />
        {t('tasks.subtasksProgress', {
          done: task.subtasksDone,
          total: task.subtaskCount,
        })}
      </span>
    ),
  ].filter(Boolean)

  if (parts.length === 0) return null
  return (
    <div className="flex min-w-0 gap-3 text-xs text-muted-foreground">
      {parts}
    </div>
  )
}
