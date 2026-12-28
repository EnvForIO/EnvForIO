/**
 * What can be done to all picked tasks at once, from the bar, by key or from
 * the right-click menu. Each is one change in Rust: it works for all or for
 * none, and one Undo takes it back.
 */
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { useChangeTasks, useDeleteTasks, useToday } from '@/api/tasks'
import { useUndoAndTell } from '@/hooks/use-undo-toast'
import { notice } from '@/lib/notice'
import type { Project, Task, TaskChange } from '@/lib/tauri-bindings'
import { usePickedTasks } from '@/store/picked-tasks-store'
import { useUIStore } from '@/store/ui-store'
import { daysTo, nextWeekOf, dateInText, tomorrowOf } from './dates'
import { rowOf } from './row-focus'

export function useManyActions() {
  const { t } = useTranslation()
  const today = useToday()
  const { ids } = usePickedTasks(state => state.selection)
  const known = usePickedTasks(state => state.tasks)
  const change = useChangeTasks()
  const deleteTasks = useDeleteTasks()
  const undo = useUndoAndTell()
  const tasks = ids.flatMap<Task>(id => known[id] ?? [])
  const count = ids.length
  const numbers = ids.map(Number)

  const tell = (what: Promise<number | null>, said: string) =>
    void what.then(
      done =>
        done !== null &&
        notice(said, {
          action: { label: t('undo.undo'), onClick: () => undo(done) },
        }),
      error => toast.error(errorText(error))
    )
  const apply = (what: TaskChange, said: string) =>
    tell(change.mutateAsync({ ids: numbers, change: what }), said)

  const allDone = tasks.every(task => task.doneAt !== null)
  const allImportant = tasks.every(task => task.isImportant)

  const plan = (date: string) => {
    const away = today === undefined ? null : daysTo(date, today)
    const said =
      away === 0
        ? t('tasks.many.plannedToday', { count })
        : away === 1
          ? t('tasks.many.plannedTomorrow', { count })
          : t('tasks.many.planned', { count, date: dateInText(date, today) })
    apply({ type: 'Plan', date }, said)
  }

  return {
    count,
    allDone,
    allImportant,
    /** Why they cannot be moved to a project, if so; as for a single one. */
    whyNotMoved: tasks.some(task => task.parentId ?? task.ideaId)
      ? t('tasks.many.cannotMove')
      : undefined,
    plan,
    planToday: () => today && plan(today),
    planTomorrow: () => today && plan(tomorrowOf(today)),
    planNextWeek: () => today && plan(nextWeekOf(today)),
    move: (project: Project | null) =>
      apply(
        { type: 'Project', project: project?.id ?? null },
        project
          ? t('tasks.many.moved', { count, project: project.name })
          : t('tasks.many.movedOut', { count })
      ),
    toggleDone: () =>
      apply(
        { type: 'Done', done: !allDone },
        allDone
          ? t('tasks.many.reopened', { count })
          : t('tasks.many.finished', { count })
      ),
    toggleStar: () =>
      apply(
        { type: 'Important', important: !allImportant },
        allImportant
          ? t('tasks.many.unstarred', { count })
          : t('tasks.many.starred', { count })
      ),
    remove: () => {
      const { selectedTaskId, selectTask } = useUIStore.getState()
      focusBeside(ids)
      if (selectedTaskId !== null && numbers.includes(selectedTaskId))
        selectTask(null)
      tell(deleteTasks.mutateAsync(numbers), t('tasks.many.deleted', { count }))
    },
  }
}

/** The row after the last of these, or the one before the first. */
function focusBeside(ids: string[]): void {
  const rows = [...document.querySelectorAll<HTMLElement>('[data-task-row]')]
  const goes = (row: HTMLElement) => {
    // A subtask goes with its task, in whose block it stands.
    const block = row.parentElement?.parentElement?.closest('[data-glide]')
    const above = block?.querySelector<HTMLElement>('[data-task-row]')
    return [row, above].some(r => ids.includes(r?.dataset['taskRow'] ?? ''))
  }
  const last = rows.map(goes).lastIndexOf(true)
  const next =
    rows[last + 1] ??
    rows
      .slice(0, last)
      .filter(row => !goes(row))
      .at(-1)
  const id = next?.dataset['taskRow']
  if (id) rowOf(Number(id))?.focus()
}
