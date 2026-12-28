/**
 * A day's events and tasks, as many as its cell has room for. The rest is
 * behind "+3 more", which opens the whole day beside the cell. What is done
 * comes last, so it is the first to go. In the week view the row grows
 * instead, so all of it shows.
 */
import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { DayText } from '@/components/DayText'
import type { CalendarEvent, Task } from '@/lib/tauri-bindings'
import { useScaled } from '@/hooks/use-scaled'
import { fitting, inTwoLines } from './calendar-range'
import { dueMark } from './due'
import { EventChip } from './EventChip'
import { startLabel } from './events'
import { TaskChip } from './TaskChip'

const GAP = 2 // px between two chips

export function DayItems({
  date,
  today,
  isWeek,
  tasks,
  events,
  colors,
}: {
  date: string
  today: string
  isWeek: boolean
  tasks: Task[]
  events: CalendarEvent[]
  colors: Map<number, string>
}) {
  const { t } = useTranslation()
  const box = useRef<HTMLDivElement>(null)
  const [{ height, width }, setSize] = useState({ height: 0, width: 0 }) // 0: not measured yet
  const chip = useScaled(22) // as h-5.5 on the chips
  const tallChip = useScaled(42) // two lines
  const letter = useScaled(6.6) // wide on average, rather too wide
  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    const measure = () =>
      setSize({ height: element.clientHeight, width: element.clientWidth })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const sorted = [
    ...tasks.filter(task => task.doneAt === null),
    ...tasks.filter(task => task.doneAt !== null),
  ]
  const isDue = (task: Task) =>
    task.scheduledDate !== date && task.dueDate !== null
  /** `roomy`: whether the title of each may take two lines. */
  const chips = (roomy: (at: number) => boolean, hasEstimate: boolean) => [
    ...events.map((e, i) => (
      <EventChip key={`e${e.id}`} event={e} date={date} isRoomy={roomy(i)} />
    )),
    ...sorted.map((task, i) => (
      <TaskChip
        key={task.id}
        task={task}
        color={task.projectId === null ? undefined : colors.get(task.projectId)}
        due={isDue(task) ? dueMark(task, today) : undefined}
        isRoomy={roomy(events.length + i)}
        hasEstimate={hasEstimate}
      />
    )),
  ]
  const count = events.length + tasks.length
  const all = isWeek || height === 0
  const shown = all ? count : fitting(count, height, chip, GAP)
  // Long titles take a second line from the top as long as the day has room.
  const letters = width / letter
  const labels = [
    ...events.map(e => `${startLabel(e, date)} ${e.title}  `),
    ...sorted.map(task => task.title + (isDue(task) ? '    ' : ' ')),
  ]
  const spare = height - (count * (chip + GAP) - GAP)
  const twoLines = all
    ? labels.map(() => true)
    : inTwoLines(labels, letters, Math.floor(spare / (tallChip - chip)))
  const items = chips(at => twoLines[at] ?? false, false)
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
            className="h-5.5 shrink-0 truncate rounded-sm text-start text-2xs font-medium text-primary hover:bg-accent"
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
            <p className="pb-1 text-ui font-semibold">
              <DayText date={date} />
            </p>
            {chips(() => true, true)}
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}
