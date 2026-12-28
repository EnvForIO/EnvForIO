/**
 * "To schedule": open tasks without a day. Drag one onto the calendar;
 * drop a scheduled task here to take it off the calendar.
 */
import { useTranslation } from 'react-i18next'
import { useScheduleTask, useUnscheduledTasks } from '@/api/calendar'
import { useDropTarget } from '@/hooks/useDropTarget'
import { cn } from '@/lib/utils'
import { TASK_DRAG_TYPE, TaskChip } from './TaskChip'

export function UnscheduledPanel({ colors }: { colors: Map<number, string> }) {
  const { t } = useTranslation()
  const { data: tasks = [] } = useUnscheduledTasks()
  const scheduleTask = useScheduleTask()
  const { dropping, handlers } = useDropTarget(TASK_DRAG_TYPE, id =>
    scheduleTask.mutate({ id, date: null })
  )

  return (
    <aside
      {...handlers}
      className={cn(
        'flex w-56 shrink-0 max-[1150px]:w-46 flex-col gap-1 overflow-y-auto ps-3 pe-(--page-pad) pt-1.5 pb-3',
        dropping && 'bg-selected/60'
      )}
    >
      <h2 className="px-1 text-ui font-semibold">
        {t('calendar.toSchedule', { count: tasks.length })}
      </h2>
      <p className="px-1 text-xs text-muted-foreground">
        {t('calendar.dragHint')}
      </p>
      {tasks.map(task => (
        <TaskChip
          key={task.id}
          task={task}
          color={
            task.projectId === null ? undefined : colors.get(task.projectId)
          }
        />
      ))}
    </aside>
  )
}
