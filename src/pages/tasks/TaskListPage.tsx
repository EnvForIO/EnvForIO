/**
 * The middle pane: the selected list's title, an "Add a task" row, open
 * tasks as ledger rows, and a folded "Completed" section. My Day also has
 * what happened since the user last worked on top (`day-start`) and the strip
 * of today's hours at the right.
 * The Tasks list also has filters (status and project).
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon, ChevronRightIcon } from 'lucide-react'
import { useNoteTodos } from '@/api/note-todos'
import { useFilteredTasks, useTasks, useToday } from '@/api/tasks'
import { FitScrollArea } from '@/components/FitScrollArea'
import { useGlide } from '@/hooks/use-glide'
import { useGrowing } from '@/hooks/use-growing'
import { DailyNoteLink } from '@/pages/notes/DailyNoteLink'
import { DayStrip } from '@/pages/plans/DayStrip'
import { cn } from '@/lib/utils'
import { useHasMany } from '@/store/picked-tasks-store'
import { useUIStore } from '@/store/ui-store'
import { fullDate, parseDate } from './dates'
import { DayStart } from './day-start/DayStart'
import { FromNotes, TodoList } from './from-notes/FromNotes'
import { SortableTasks } from './SortableTasks'
import { POOL, type TaskFilter } from './filter'
import { flatten, nest } from './nest'
import { PickedTasksBar } from './PickedTasksBar'
import { TaskAddRow } from './TaskAddRow'
import { TaskFilters } from './TaskFilters'
import { TodayEvents } from './TodayEvents'
import { TodayNote } from './TodayNote'
import { ToSchedule } from './ToSchedule'
import { usePickingOn } from './usePicking'
import { monthDay } from '@/lib/day-label'
import { tip } from '@/lib/tip'

export function TaskListPage() {
  const { t } = useTranslation()
  const view = useUIStore(state => state.selectedView)
  const today = useToday()
  const [filter, setFilter] = useState<TaskFilter>(POOL)
  const filtering = view === 'Tasks'
  const listed = useTasks(view, !filtering)
  const filtered = useFilteredTasks(filter.status, filter.project, filtering)
  const noteTodos = useNoteTodos(view === 'MyDay')
  const doneTodos = (view === 'MyDay' && noteTodos?.done) || []
  const { data: tasks = [], isLoading, error } = filtering ? filtered : listed
  const [showCompleted, setShowCompleted] = useState(false)
  const list = useGlide<HTMLDivElement>([view, filter, isLoading])
  usePickingOn([view, filter])
  const hasBar = useHasMany()
  const listKey = JSON.stringify([view, filter])
  // Years of finished tasks: only those near what is in sight are in the page.
  const { count: doneShown, end } = useGrowing(listKey, 100)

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

  // One project's tasks are added on its page, not here.
  const empty = filter.status === 'All' && !canAdd ? 'project' : filter.status
  // Which project a task is in, unless the filter already says so.
  const showProject = !filtering || !filter.project

  return (
    <div className="panes">
      <div className="pane flex min-w-0 flex-1 flex-col pt-(--page-top)">
        <header className="page-col page-head">
          <div className="page-title flex-1">
            <h1 className="type-page">{t(`tasks.view.${view}`)}</h1>
            {view === 'MyDay' && today && (
              <>
                <span
                  {...tip(fullDate(today))}
                  className="shrink-0 text-ui text-muted-foreground"
                >
                  {monthDay(parseDate(today))}
                </span>
                <TodayNote today={today} />
              </>
            )}
          </div>
          {view === 'MyDay' && <DailyNoteLink />}
        </header>

        {filtering && (
          <div className="page-col">
            <TaskFilters filter={filter} onChange={setFilter} />
          </div>
        )}

        <div className="relative flex min-h-0 flex-1 flex-col">
          <FitScrollArea className="min-h-0 flex-1">
            <div
              ref={list}
              className={cn(
                'page-col task-list flex flex-col',
                hasBar ? 'pb-20' : 'pb-6'
              )}
            >
              {view === 'MyDay' && <DayStart />}
              {view === 'MyDay' && today && <TodayEvents today={today} />}
              {canAdd && <TaskAddRow view={view} readsEstimate />}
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
                    : t(`tasks.filter.empty.${empty}`)}
                </p>
              )}

              {onlyDone ? (
                <SortableTasks
                  key={listKey}
                  tasks={tasks.slice(0, doneShown)}
                  view={view}
                  sortable={false}
                  showProject={showProject}
                />
              ) : (
                <SortableTasks
                  key={listKey}
                  tasks={open}
                  view={view}
                  sortable={sortable}
                  showProject={showProject}
                />
              )}

              {view === 'MyDay' && today && noteTodos && (
                <FromNotes todos={noteTodos} today={today} />
              )}

              {done.length + doneTodos.length > 0 && (
                <>
                  <button
                    type="button"
                    data-glide="completed"
                    onClick={() => setShowCompleted(!showCompleted)}
                    className="mt-5 mb-1 flex items-center gap-1 text-ui font-medium"
                  >
                    {showCompleted ? (
                      <ChevronDownIcon className="size-4" />
                    ) : (
                      <ChevronRightIcon className="size-4" />
                    )}
                    {t('tasks.completed', {
                      count: done.length + doneTodos.length,
                    })}
                  </button>
                  {showCompleted && (
                    <SortableTasks
                      tasks={completed.slice(0, doneShown)}
                      view={view}
                      sortable={false}
                      showProject={showProject}
                    />
                  )}
                  {showCompleted && today && (
                    <TodoList todos={doneTodos} today={today} />
                  )}
                </>
              )}

              {(onlyDone ? tasks : showCompleted ? completed : []).length >
                doneShown && <div ref={end} />}

              {view === 'MyDay' && today && <ToSchedule today={today} />}
            </div>
          </FitScrollArea>
          <PickedTasksBar />
        </div>
      </div>
      {view === 'MyDay' && (
        <div className="day-strip pane hidden lg:flex">
          <DayStrip />
        </div>
      )}
    </div>
  )
}
