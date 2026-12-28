/**
 * A task's right-click menu in lists, project modules and the board:
 * open it, plan it for today, tomorrow or next week, important, pin, done,
 * and delete with Undo. On one of several picked rows it is for all of them.
 */
import { useTranslation } from 'react-i18next'
import {
  CalendarArrowUpIcon,
  CalendarDaysIcon,
  CircleCheckIcon,
  CircleIcon,
  PanelRightOpenIcon,
  PinIcon,
  PinOffIcon,
  StarIcon,
  StarOffIcon,
  SunIcon,
  SunMediumIcon,
  Trash2Icon,
} from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import type { Task } from '@/lib/tauri-bindings'
import { isOneOfMany, usePickedTasks } from '@/store/picked-tasks-store'
import { useUIStore } from '@/store/ui-store'
import { useManyActions } from './useManyActions'
import { useTaskActions } from './useTaskActions'

export function TaskMenu({
  task,
  children,
}: {
  task: Task
  children: React.ReactNode // the row; it becomes the trigger
}) {
  const isMany = usePickedTasks(s => isOneOfMany(task.id, s.selection))
  return (
    <ContextMenu modal={false}>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent>
        {isMany ? <ManyItems /> : <OneItems task={task} />}
      </ContextMenuContent>
    </ContextMenu>
  )
}

function OneItems({ task }: { task: Task }) {
  const { t } = useTranslation()
  const selectTask = useUIStore(state => state.selectTask)
  const actions = useTaskActions(task)
  const { done, inMyDay } = actions
  return (
    <>
      <ContextMenuItem onSelect={() => selectTask(task.id)}>
        <PanelRightOpenIcon />
        {t('tasks.menu.open')}
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem onSelect={actions.toggleMyDay}>
        {inMyDay ? <SunMediumIcon /> : <SunIcon />}
        {inMyDay ? t('tasks.removeFromMyDay') : t('tasks.addToMyDay')}
      </ContextMenuItem>
      <ContextMenuItem onSelect={actions.planTomorrow}>
        <CalendarArrowUpIcon />
        {t('tasks.tomorrow')}
      </ContextMenuItem>
      <ContextMenuItem onSelect={actions.planNextWeek}>
        <CalendarDaysIcon />
        {t('tasks.nextWeek')}
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem onSelect={actions.toggleStar}>
        {task.isImportant ? <StarOffIcon /> : <StarIcon />}
        {task.isImportant
          ? t('tasks.unmarkImportant')
          : t('tasks.markImportant')}
      </ContextMenuItem>
      {/* A subtask keeps its place under its parent, so it has no pin. */}
      {task.parentId === null && (
        <ContextMenuItem onSelect={actions.togglePin}>
          {task.isPinned ? <PinOffIcon /> : <PinIcon />}
          {task.isPinned ? t('tasks.unpin') : t('tasks.pin')}
        </ContextMenuItem>
      )}
      <ContextMenuItem onSelect={actions.toggleDone}>
        {done ? <CircleIcon /> : <CircleCheckIcon />}
        {done ? t('tasks.markOpen') : t('tasks.markDone')}
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem variant="destructive" onSelect={actions.remove}>
        <Trash2Icon />
        {task.subtaskCount > 0
          ? t('tasks.menu.deleteWithSubtasks', { count: task.subtaskCount })
          : t('tasks.delete')}
      </ContextMenuItem>
    </>
  )
}

/** For all picked tasks. */
function ManyItems() {
  const { t } = useTranslation()
  const actions = useManyActions()
  return (
    <>
      <ContextMenuItem onSelect={actions.planToday}>
        <SunIcon />
        {t('tasks.today')}
      </ContextMenuItem>
      <ContextMenuItem onSelect={actions.planTomorrow}>
        <CalendarArrowUpIcon />
        {t('tasks.tomorrow')}
      </ContextMenuItem>
      <ContextMenuItem onSelect={actions.planNextWeek}>
        <CalendarDaysIcon />
        {t('tasks.nextWeek')}
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem onSelect={actions.toggleStar}>
        {actions.allImportant ? <StarOffIcon /> : <StarIcon />}
        {actions.allImportant
          ? t('tasks.unmarkImportant')
          : t('tasks.markImportant')}
      </ContextMenuItem>
      <ContextMenuItem onSelect={actions.toggleDone}>
        {actions.allDone ? <CircleIcon /> : <CircleCheckIcon />}
        {actions.allDone ? t('tasks.markOpen') : t('tasks.markDone')}
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem variant="destructive" onSelect={actions.remove}>
        <Trash2Icon />
        {t('tasks.many.deleteThem', { count: actions.count })}
      </ContextMenuItem>
    </>
  )
}
