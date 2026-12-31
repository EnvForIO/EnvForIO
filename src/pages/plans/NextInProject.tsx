/**
 * Under a project that is behind: the next tasks of the part that decides
 * it, each with "Today", or, when that part has none, a line to add one.
 */
import { useTranslation } from 'react-i18next'
import { useModules, useProjectTasks } from '@/api/projects'
import { useScheduleTask } from '@/api/calendar'
import { formatMinutes } from '@/lib/duration'
import type { Limit } from '@/lib/tauri-bindings'
import { TaskAddRow } from '@/pages/tasks/TaskAddRow'
import { useUIStore } from '@/store/ui-store'
import { nextTasks } from './next-tasks'
import { named } from '@/i18n/words'

export function NextInProject({
  projectId,
  limit,
  today,
}: {
  projectId: number
  limit: Limit
  today: string
}) {
  const { t } = useTranslation()
  const { data: modules } = useModules(projectId)
  const { data: all } = useProjectTasks(projectId)
  const scheduleTask = useScheduleTask()
  const selectTask = useUIStore(state => state.selectTask)
  if (!modules || !all) return null

  const { tasks, module, empty } = nextTasks(limit, all, modules, today)
  if (empty)
    return (
      <div className="quiet-add ps-4">
        <TaskAddRow
          projectId={projectId}
          moduleId={module?.id ?? null}
          readsEstimate
          placeholder={
            module
              ? t('plans.addNext', { name: module.name })
              : t('plans.addNextProject')
          }
        />
      </div>
    )
  return (
    <ul className="flex flex-col ps-4 pb-2">
      {tasks.map(task => (
        <li key={task.id} className="flex h-7 items-center gap-3">
          <button
            type="button"
            onClick={() => selectTask(task.id)}
            className="min-w-0 truncate text-start text-ui hover:underline"
          >
            {task.title}
          </button>
          {task.estimateMinutes !== null && (
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {formatMinutes(task.estimateMinutes)}
            </span>
          )}
          <button
            type="button"
            className="ms-auto shrink-0 rounded-sm text-xs text-primary hover:underline"
            aria-label={named(t('tasks.today'), task.title)}
            onClick={() => scheduleTask.mutate({ id: task.id, date: today })}
          >
            {t('tasks.today')}
          </button>
        </li>
      ))}
    </ul>
  )
}
