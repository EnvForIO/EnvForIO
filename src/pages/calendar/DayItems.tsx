/**
 * A day's events and tasks, as many as its cell has room for. The rest is
 * behind "+3 more", which opens the whole day beside the cell. What is done
 * comes last, so it is the first to go.
 */
import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import type { CalendarEvent, Task } from '@/lib/tauri-bindings'
import { useScaled } from '@/hooks/use-scaled'
import { dateLabel } from '@/pages/tasks/dates'
import { fitting } from './calendar-range'
import { EventChip } from './EventChip'
import { TaskChip } from './TaskChip'

const GAP = 2 // px between two chips

export function DayItems({
  date,
  tasks,
  events,
  colors,
}: {
  date: string
  tasks: Task[]
  events: CalendarEvent[]
  colors: Map<number, string>
}) {
  const { t } = useTranslation()
  const box = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(0) // 0: not measured yet
  const chip = useScaled(22) // as h-5.5 on the chips
  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    const measure = () => setHeight(element.clientHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const sorted = [
    ...tasks.filter(task => task.doneAt === null),
    ...tasks.filter(task => task.doneAt !== null),
  ]
  const items = [
    ...events.map(e => <EventChip key={`e${e.id}`} event={e} date={date} />),
    ...sorted.map(task => (
      <TaskChip
        key={task.id}
        task={task}
        color={task.projectId === null ? undefined : colors.get(task.projectId)}
        dueMarker={task.scheduledDate !== date}
      />
    )),
  ]
  const shown =
    height === 0 ? items.length : fitting(items.length, height, chip, GAP)
  const hidden = items.length - shown

  return (
    <div
      ref={box}
      className="@container flex min-h-0 flex-1 flex-col gap-0.5 overflow-hidden"
    >
      {items.slice(0, shown)}
      {hidden > 0 && (
        <Popover>
          <PopoverTrigger
            onDoubleClick={e => e.stopPropagation()}
            className="h-5.5 shrink-0 truncate rounded-sm px-1 text-start text-2xs font-medium text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground"
          >
            <span className="@max-[4.25rem]:hidden">
              {t('calendar.more', { count: hidden })}
            </span>
            <span className="@min-[4.25rem]:hidden">+{hidden}</span>
          </PopoverTrigger>
          <PopoverContent
            className="flex max-h-80 w-72 flex-col gap-1 overflow-y-auto p-3"
            onDoubleClick={e => e.stopPropagation()}
          >
            <p className="pb-1 text-ui font-semibold">{dateLabel(date)}</p>
            {items}
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}
