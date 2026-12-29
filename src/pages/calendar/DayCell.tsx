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
import { monthDay } from '@/lib/day-label'
import { parseDate } from '@/pages/tasks/dates'
import type { DayMark } from '@/pages/submissions/around/marks'
import { DayItems } from './DayItems'
import { TASK_DRAG_TYPE } from './drag-task'

interface Props {
  date: string
  today: string
  outside: boolean // belongs to the previous or next month in month view
  tall: boolean // week view
  tasks: Task[]
  events: CalendarEvent[] // of subscribed calendars, read-only
  marks: DayMark[] // of submissions
  note: string | undefined
  override: number | undefined // available minutes set for this date only
  colors: Map<number, string>
  onOpen: (date: string) => void // the day dialog
  /** Instead of planning a dropped task for the day (the week's top row). */
  onDropTask?: (id: number) => void
}

export function DayCell(props: Props) {
  const { date, today, outside, tall, tasks, events, note, override } = props
  const { marks, colors, onOpen, onDropTask } = props
  const { t } = useTranslation()
  const isFirst = date.endsWith('-01') // names the month, where weeks run on
  const scheduleTask = useScheduleTask()
  const { dropping, handlers } = useDropTarget(TASK_DRAG_TYPE, id =>
    onDropTask ? onDropTask(id) : scheduleTask.mutate({ id, date })
  )

  return (
    <ContextMenu modal={false}>
      <ContextMenuTrigger asChild>
        <div
          onDoubleClick={() => onOpen(date)}
          {...handlers}
          className={cn(
            'flex min-h-0 flex-col gap-0.5 min-w-0 overflow-x-visible overflow-y-clip border-t pt-1 pb-1 transition-colors duration-100',
            tall ? 'min-h-64' : 'min-h-22',
            outside && 'text-muted-foreground',
            dropping && 'bg-selected/60'
          )}
        >
          <div className="flex h-6 items-center gap-1 text-xs tabular-nums">
            <span
              className={cn(
                'whitespace-nowrap',
                isFirst && 'font-semibold',
                // The circle hangs in the margin: the number stays in line.
                date === today &&
                  '-mx-[0.3125rem] flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-[0.3125rem] font-semibold text-primary-foreground'
              )}
            >
              {isFirst ? monthDay(parseDate(date)) : Number(date.slice(8))}
            </span>
            {override !== undefined && (
              <span className="rounded bg-muted px-1 text-2xs">
                {override === 0 ? t('calendar.rest') : formatMinutes(override)}
              </span>
            )}
          </div>
          {note && (
            <p className="truncate text-2xs text-muted-foreground">{note}</p>
          )}
          <DayItems
            date={date}
            today={today}
            isWeek={tall}
            tasks={tasks}
            events={events}
            marks={marks}
            colors={colors}
          />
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
