/**
 * One task on the Todo Duo card: its circle, title, date tag and star.
 * Right-click opens the app's menu: rename, pin, star, date, delete.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  CalendarArrowUpIcon,
  CalendarClockIcon,
  CalendarXIcon,
  PencilIcon,
  PinIcon,
  StarIcon,
  Trash2Icon,
} from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import {
  toUpdate,
  useDeleteTask,
  useSetTaskDone,
  useToday,
  useUpdateTask,
} from '@/api/tasks'
import { DayText } from '@/components/DayText'
import { TaskCheck } from '@/components/TaskCheck'
import type { Task, TaskUpdate } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { formatDate, isOverdue, parseDate } from '@/pages/tasks/dates'
import { isEnter } from '@/lib/keys'
import { scaled } from '@/lib/text-size'

const tomorrowOf = (today: string) => {
  const d = parseDate(today)
  return formatDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1))
}

const MENU = 208 // px, the width all menus have at least (`menu-styles.ts`)
const EDGE = 4

/** The menu opens beside the pointer, to either side. In a card hardly wider
 *  than the menu there can be room on neither: then it begins further left. */
function keepMenuInside(event: { clientX: number }): void {
  const width = scaled(MENU) + EDGE
  const last = window.innerWidth - width
  if (event.clientX > last && event.clientX < width)
    event.clientX = Math.max(0, last - EDGE)
}

export function CardRow({ task, day }: { task: Task; day: string }) {
  const { t } = useTranslation()
  const today = useToday()
  const setDone = useSetTaskDone()
  const updateTask = useUpdateTask()
  const deleteTask = useDeleteTask()
  const [renaming, setRenaming] = useState(false)
  const [title, setTitle] = useState(task.title)

  const done = task.doneAt !== null
  const save = (change: Partial<TaskUpdate>) =>
    updateTask.mutate({
      id: task.id,
      update: { ...toUpdate(task), ...change },
    })

  const finishRename = () => {
    setRenaming(false)
    if (title.trim() !== '' && title !== task.title) save({ title })
    else setTitle(task.title)
  }

  return (
    <ContextMenu modal={false}>
      <ContextMenuTrigger asChild onContextMenu={keepMenuInside}>
        <div className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-accent data-[state=open]:bg-foreground/5">
          <TaskCheck
            title={task.title}
            done={done}
            onChange={now => setDone.mutate({ id: task.id, done: now })}
          />
          {renaming ? (
            <input
              autoFocus
              value={title}
              onChange={e => setTitle(e.target.value)}
              onBlur={finishRename}
              onKeyDown={e => isEnter(e) && finishRename()}
              className="min-w-0 flex-1 rounded bg-foreground/10 px-1 outline-none"
            />
          ) : (
            <span
              className={cn(
                'min-w-0 flex-1 truncate',
                done && 'text-muted-foreground line-through'
              )}
            >
              {task.title}
            </span>
          )}
          {task.isPinned && (
            <PinIcon className="size-3 text-muted-foreground" />
          )}
          {task.dueDate !== null && task.dueDate !== day && (
            <DayText
              date={task.dueDate}
              className={cn(
                'shrink-0 rounded bg-foreground/10 px-1.5 text-2xs text-muted-foreground',
                !done && isOverdue(task.dueDate, today) && 'text-destructive'
              )}
            />
          )}
          <button
            type="button"
            aria-label={
              task.isImportant
                ? t('tasks.unmarkImportant')
                : t('tasks.markImportant')
            }
            onClick={() => save({ isImportant: !task.isImportant })}
          >
            <StarIcon
              className={cn(
                'size-3.5',
                task.isImportant
                  ? 'fill-primary text-primary'
                  : 'text-foreground/30'
              )}
            />
          </button>
        </div>
      </ContextMenuTrigger>
      {/* No focus back to the row on close, or Rename's box would lose it at once. */}
      <ContextMenuContent onCloseAutoFocus={e => e.preventDefault()}>
        <ContextMenuItem onSelect={() => setRenaming(true)}>
          <PencilIcon />
          {t('duo.menu.rename')}
        </ContextMenuItem>
        {task.parentId === null && (
          <ContextMenuItem onSelect={() => save({ isPinned: !task.isPinned })}>
            <PinIcon />
            {task.isPinned ? t('tasks.unpin') : t('tasks.pin')}
          </ContextMenuItem>
        )}
        <ContextMenuItem
          onSelect={() => save({ isImportant: !task.isImportant })}
        >
          <StarIcon />
          {task.isImportant
            ? t('tasks.unmarkImportant')
            : t('tasks.markImportant')}
        </ContextMenuItem>
        {today && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem onSelect={() => save({ dueDate: today })}>
              <CalendarClockIcon />
              {t('duo.menu.dueToday')}
            </ContextMenuItem>
            <ContextMenuItem
              onSelect={() => save({ dueDate: tomorrowOf(today) })}
            >
              <CalendarArrowUpIcon />
              {t('duo.menu.dueTomorrow')}
            </ContextMenuItem>
            <ContextMenuItem
              disabled={task.dueDate === null}
              onSelect={() => save({ dueDate: null })}
            >
              <CalendarXIcon />
              {t('duo.menu.removeDate')}
            </ContextMenuItem>
          </>
        )}
        <ContextMenuSeparator />
        <ContextMenuItem
          variant="destructive"
          onSelect={() => deleteTask.mutate(task.id)}
        >
          <Trash2Icon />
          {t('tasks.delete')}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
