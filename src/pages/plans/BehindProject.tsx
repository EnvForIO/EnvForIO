/**
 * In "Why?" on My Day, a line for each project that is behind: what is due,
 * and on a click the next tasks of the part that decides it. The line opens
 * the project.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjectTasks } from '@/api/projects'
import type { Project, ProjectHealth } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import { NextInProject } from './NextInProject'

export function BehindProject({
  project,
  its,
  today,
}: {
  project: Project
  its: ProjectHealth
  today: string
}) {
  const { t } = useTranslation()
  const selectProject = useUIStore(state => state.selectProject)
  const { data: tasks = [] } = useProjectTasks(project.id)
  const [open, setOpen] = useState(false)
  // A subtask counts with its task.
  const due = tasks.filter(
    task =>
      task.parentId === null &&
      task.doneAt === null &&
      task.dueDate !== null &&
      task.dueDate <= today
  ).length
  const state = t(`plans.isLate.${its.health}`)

  return (
    <div>
      <div className="flex items-baseline gap-3">
        <button
          type="button"
          onClick={() => selectProject(project.id)}
          className="group flex min-w-0 rounded-sm text-start"
        >
          <span className="truncate group-hover:underline">{project.name}</span>
          <span className="shrink-0 whitespace-pre">
            {` ${due > 0 ? t('plans.lateDue', { state, count: due }) : state}`}
          </span>
        </button>
        {its.limit && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="shrink-0 rounded-sm text-xs text-primary hover:underline"
          >
            {t(open ? 'plans.hideNext' : 'plans.showNext')}
          </button>
        )}
      </div>
      {open && its.limit && (
        <NextInProject projectId={project.id} limit={its.limit} today={today} />
      )}
    </div>
  )
}
