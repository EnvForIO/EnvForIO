/**
 * One task in a list, as a ledger row: no box,
 * a hairline under it, the title with a short meta line, and two aligned
 * columns at the right for the estimate and the date, so a list reads
 * down like a table. A task with subtasks folds them with the arrow after its
 * title. The star shows on hover unless the task is starred.
 * Clicking the row opens it in the details pane; right-click for its menu.
 * Ctrl and Shift pick several rows, to change them together (`usePicking`).
 *
 * The buttons inside are for the mouse: by keyboard a list is one Tab stop
 * and the row has keys for them (`useRowKeys`).
 */
import { startTransition, useOptimistic } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ChevronDownIcon,
  ChevronRightIcon,
  PinIcon,
  PlayIcon,
  StarIcon,
} from 'lucide-react'
import { useRunningTimer, useStartTimer, useStopTimer } from '@/api/timer'
import { StopIcon } from '@/components/StopIcon'
import type { Task, TaskView } from '@/lib/tauri-bindings'
import { formatMinutes } from '@/lib/duration'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { usePickedTasks } from '@/store/picked-tasks-store'
import { useUIStore } from '@/store/ui-store'
import { IconButton } from '@/components/IconButton'
import { TaskCheck } from '@/components/TaskCheck'
import { dateWith, fullDate, isOverdue } from './dates'
import { PlanButtons } from './PlanButtons'
import { TaskMenu } from './TaskMenu'
import { TaskRowMeta } from './TaskRowMeta'
import { clickRow, pressRow, usePicked } from './usePicking'
import { ROW_KEYS, useRowKeys } from './useRowKeys'
import { useTaskActions } from './useTaskActions'

interface Props {
  task: Task
  view: TaskView
  /** Its subtasks are listed under it: folded or not (undefined = none listed). */
  folded?: boolean
  onToggleFold?: () => void
  /** Shown under its parent, so the parent's title is not repeated. */
  nested?: boolean
  /** Say which project it is in (not on the project's own page). */
  showProject?: boolean
  /** Offer "Today" and "Tomorrow" (To plan). */
  planning?: boolean
  /** The one row of its list that Tab goes to. */
  tabStop: boolean
}

export function TaskRow({
  task,
  view,
  folded,
  onToggleFold,
  nested = false,
  showProject = false,
  planning = false,
  tabStop,
}: Props) {
  const { t } = useTranslation()
  const selected = useUIStore(state => state.selectedTaskId === task.id)
  const { isPicked, hasPicked } = usePicked(task)
  const running = useRunningTimer().data?.taskId === task.id
  const startTimer = useStartTimer()
  const stopTimer = useStopTimer()
  const saved = useTaskActions(task)
  // Ticked at once; the lists take a moment longer to be read again.
  const [done, showDone] = useOptimistic(saved.done)
  const toggleDone = () =>
    startTransition(async () => {
      showDone(!done)
      await saved.toggleDone()
    })
  const actions = { ...saved, done, toggleDone }
  const { today } = actions
  const onKeyDown = useRowKeys(task, actions, { folded, toggle: onToggleFold })

  // The date column: the deadline when there is one, else a day still to
  // come that the task is planned for ("Do on"). Each carries its word, so
  // the two never look alike.
  const toCome =
    !done && today && task.scheduledDate !== null && task.scheduledDate > today
  const what = task.dueDate !== null ? 'due' : 'doOn'
  const date = task.dueDate ?? (toCome ? task.scheduledDate : null)

  return (
    <TaskMenu task={task}>
      <div
        role="button"
        tabIndex={tabStop ? 0 : -1}
        data-task-row={task.id}
        aria-keyshortcuts={ROW_KEYS}
        aria-pressed={isPicked || undefined}
        onMouseDown={pressRow}
        onClick={e => clickRow(e, task.id)}
        onContextMenu={() => {
          // On another row the menu is for that one alone.
          if (hasPicked && !isPicked) usePickedTasks.getState().clear()
        }}
        onKeyDown={onKeyDown}
        className={cn(
          'task-row group relative flex items-center gap-3 rounded-md text-start',
          nested && 'task-row-nested',
          (hasPicked ? isPicked : selected) && 'task-row-on'
        )}
      >
        <TaskCheck
          title={task.title}
          done={done}
          onChange={actions.toggleDone}
          isLarge={!nested}
          tabIndex={-1}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <div
              data-tip-on-focus
              className={cn(
                'truncate',
                nested ? 'text-ui' : 'text-base',
                done && 'text-muted-foreground line-through'
              )}
            >
              {task.title}
            </div>
            {folded !== undefined && (
              <IconButton
                tabIndex={-1}
                label={
                  folded ? t('tasks.showSubtasks') : t('tasks.hideSubtasks')
                }
                aria-expanded={!folded}
                onClick={e => {
                  e.stopPropagation()
                  onToggleFold?.()
                }}
                className="shrink-0 text-muted-foreground hover:text-foreground"
              >
                {folded ? (
                  <ChevronRightIcon className="size-4" />
                ) : (
                  <ChevronDownIcon className="size-4" />
                )}
              </IconButton>
            )}
          </div>
          <TaskRowMeta
            task={task}
            shows={{
              project: showProject && !nested,
              parent: !nested,
              myDay: actions.inMyDay && view !== 'MyDay',
            }}
          />
        </div>
        {task.isPinned && (
          <PinIcon className="size-3.5 shrink-0 text-muted-foreground" />
        )}
        {!done && (
          <IconButton
            tabIndex={-1}
            label={running ? t('timer.stop') : t('timer.start')}
            onClick={e => {
              e.stopPropagation()
              if (running) stopTimer.mutate(undefined)
              else startTimer.mutate(task.id)
            }}
            className={cn(!running && 'opacity-0 group-hover:opacity-100')}
          >
            {running ? (
              <StopIcon />
            ) : (
              <PlayIcon className="size-3.5 text-muted-foreground" />
            )}
          </IconButton>
        )}
        {planning && <PlanButtons actions={actions} />}
        <span className="w-12 shrink-0 text-end text-xs text-muted-foreground tabular-nums">
          {task.estimateMinutes !== null && formatMinutes(task.estimateMinutes)}
        </span>
        <span
          {...tip(date ? fullDate(date) : undefined)}
          className={cn(
            'min-w-22 shrink-0 text-end text-xs whitespace-nowrap text-muted-foreground',
            !done && isOverdue(task.dueDate, today) && 'text-destructive'
          )}
        >
          {date && dateWith(t, what, date, today)}
        </span>
        <IconButton
          tabIndex={-1}
          label={
            task.isImportant
              ? t('tasks.unmarkImportant')
              : t('tasks.markImportant')
          }
          onClick={e => {
            e.stopPropagation()
            actions.toggleStar()
          }}
          className={cn(
            !task.isImportant && 'opacity-0 group-hover:opacity-100'
          )}
        >
          <StarIcon
            className={cn(
              'size-4',
              task.isImportant
                ? 'fill-primary text-primary'
                : 'text-muted-foreground'
            )}
          />
        </IconButton>
      </div>
    </TaskMenu>
  )
}
