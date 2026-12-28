/**
 * The middle pane: the selected list's title, an "Add a task" row, open
 * tasks as ledger rows, and a folded "Completed" section. My Day also has
 * the machines in one line and today's safety line on top and the strip of today's hours at the right.
 * The Tasks list also has filters (status and project).
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon, ChevronRightIcon } from 'lucide-react'
import {
  useCreateTask,
  useFilteredTasks,
  useTasks,
  useToday,
} from '@/api/tasks'
import { AddRow } from '@/components/AddRow'
import { FitScrollArea } from '@/components/FitScrollArea'
import { DailyNoteLink } from '@/pages/notes/DailyNoteLink'
import { DayStrip } from '@/pages/plans/DayStrip'
import { SafetyLineCard } from '@/pages/plans/SafetyLineCard'
import { useUIStore } from '@/store/ui-store'
import { dateLabel } from './dates'
import { SortableTasks } from './SortableTasks'
import { POOL, type TaskFilter } from './filter'
import { MachinesLine } from './MachinesLine'
import { flatten, nest } from './nest'
import { TaskFilters } from './TaskFilters'
import { TodayNote } from './TodayNote'
import { ToSchedule } from './ToSchedule'

export function TaskListPage() {
  const { t } = useTranslation()
  const view = useUIStore(state => state.selectedView)
  const today = useToday()
  const [filter, setFilter] = useState<TaskFilter>(POOL)
  const filtering = view === 'Tasks'
  const list = useTasks(view, !filtering)
  const filtered = useFilteredTasks(filter.status, filter.project, filtering)
  const { data: tasks = [], isLoading, error } = filtering ? filtered : list
  const createTask = useCreateTask()
  const [draft, setDraft] = useState('')
  const [showCompleted, setShowCompleted] = useState(false)

  // "Done" lists only finished tasks, so it shows them instead of folding them.
  // A parent decides where its subtasks go: an open parent keeps its done
  // subtasks under it, and a done one takes them to Completed.
  const onlyDone = filtering && filter.status === 'Done'
  const groups = nest(tasks)
  const open = onlyDone
    ? []
    : flatten(groups.filter(g => g.task.doneAt === null))
  const done = onlyDone ? [] : groups.filter(g => g.task.doneAt !== null)
  const completed = flatten(done)
  // "With deadline" and "Done" are sorted by date, so a dragged order would not show.
  const sortable = !filtering || filter.status === 'All'
  // A new task goes into the pool (no project, no date): only offer it where it will show.
  const canAdd =
    !filtering ||
    (filter.status === 'All' &&
      (filter.project === null || filter.project === 0))
  const unfiltered =
    !filtering || (filter.status === POOL.status && filter.project === 0)

  const add = () => {
    const title = draft.trim()
    if (title === '') return
    createTask.mutate({ title, view })
    setDraft('')
  }

  return (
    <div className="panes">
      <div className="pane page-pad flex min-w-0 flex-1 flex-col">
        <div className="page-measure flex min-h-0 flex-1 flex-col gap-6">
          <header>
            <div className="flex items-baseline gap-3">
              <h1 className="type-page">{t(`tasks.view.${view}`)}</h1>
              {view === 'MyDay' && today && (
                <span className="text-sm text-muted-foreground">
                  {dateLabel(today)}
                </span>
              )}
              {view === 'MyDay' && <DailyNoteLink />}
            </div>

            {view === 'MyDay' && <MachinesLine />}
            {view === 'MyDay' && today && <TodayNote today={today} />}
          </header>

          {view === 'MyDay' && <SafetyLineCard />}
          {filtering && <TaskFilters filter={filter} onChange={setFilter} />}

          <FitScrollArea className="min-h-0 flex-1">
            <div className="task-list flex flex-col pb-6">
              {canAdd && (
                <AddRow
                  value={draft}
                  onChange={setDraft}
                  onAdd={add}
                  placeholder={t('tasks.addPlaceholder')}
                />
              )}
              {isLoading && (
                <p className="text-sm text-muted-foreground">
                  {t('tasks.loading')}
                </p>
              )}
              {error && (
                <p className="text-sm text-destructive">
                  {t('tasks.loadFailed')}
                </p>
              )}
              {!isLoading && tasks.length === 0 && (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  {unfiltered
                    ? t(`tasks.empty.${view}`)
                    : t('tasks.filter.empty')}
                </p>
              )}

              {onlyDone ? (
                <SortableTasks tasks={tasks} view={view} sortable={false} />
              ) : (
                <SortableTasks tasks={open} view={view} sortable={sortable} />
              )}

              {done.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowCompleted(!showCompleted)}
                    className="mt-5 mb-1 flex items-center gap-1 text-ui font-medium text-muted-foreground hover:text-foreground"
                  >
                    {showCompleted ? (
                      <ChevronDownIcon className="size-4" />
                    ) : (
                      <ChevronRightIcon className="size-4" />
                    )}
                    {t('tasks.completed', { count: done.length })}
                  </button>
                  {showCompleted && (
                    <SortableTasks
                      tasks={completed}
                      view={view}
                      sortable={false}
                    />
                  )}
                </>
              )}

              {view === 'MyDay' && today && <ToSchedule today={today} />}
            </div>
          </FitScrollArea>
        </div>
      </div>
      {view === 'MyDay' && (
        <div className="pane hidden lg:flex">
          <DayStrip />
        </div>
      )}
    </div>
  )
}
