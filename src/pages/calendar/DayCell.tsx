/**
 * One day on the calendar: date, available time if it differs from the
 * usual, the note, events of subscribed calendars, and its tasks. Drop a task to schedule it here;
 * right-click for a new task, the note and the day's available time.
 */
import { useTranslation } from 'react-i18next'
import { CalendarPlusIcon } from 'lucide-react'
import { useScheduleTask } from '@/api/calendar'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { formatMinutes } from '@/lib/duration'
import type { CalendarEvent, Task } from '@/lib/tauri-bindings'
import { useDropTarget } from '@/hooks/useDropTarget'
import { cn } from '@/lib/utils'
import { DayItems } from './DayItems'
import { TASK_DRAG_TYPE } from './TaskChip'

interface Props {
  date: string
  today: string | undefined
  outside: boolean // belongs to the previous or next month in month view
  tall: boolean // week view
  tasks: Task[]
  events: CalendarEvent[] // of subscribed calendars, read-only
  note: string | undefined
  override: number | undefined // available minutes set for this date only
  colors: Map<number, string>
  onOpen: (date: string) => void // the day dialog
}

export function DayCell(props: Props) {
  const { date, today, outside, tall, tasks, events, note, override } = props
  const { colors, onOpen } = props
  const { t } = useTranslation()
  const scheduleTask = useScheduleTask()
  const { dropping, handlers } = useDropTarget(TASK_DRAG_TYPE, id =>
    scheduleTask.mutate({ id, date })
  )

  return (
    <ContextMenu modal={false}>
      <ContextMenuTrigger asChild>
        <div
          onDoubleClick={() => onOpen(date)}
          {...handlers}
          className={cn(
            'flex min-h-0 flex-col gap-0.5 overflow-hidden border-r border-b p-1 transition-colors duration-100',
            tall ? 'min-h-64' : 'min-h-20',
            outside && 'bg-muted/40 text-muted-foreground',
            dropping && 'bg-selected/60'
          )}
        >
          <div className="flex items-center gap-1 text-xs">
            <span
              className={cn(
                'flex size-5 items-center justify-center rounded-full',
                date === today &&
                  'bg-primary font-semibold text-primary-foreground'
              )}
            >
              {Number(date.slice(8))}
            </span>
            {override !== undefined && (
              <span className="rounded bg-muted px-1 text-2xs">
                {override === 0 ? t('calendar.rest') : formatMinutes(override)}
              </span>
            )}
          </div>
          {note && (
            <p className="truncate px-1 text-2xs text-muted-foreground">
              {note}
            </p>
          )}
          <DayItems date={date} tasks={tasks} events={events} colors={colors} />
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onSelect={() => onOpen(date)}>
          <CalendarPlusIcon />
          {t('calendar.menu.open')}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
