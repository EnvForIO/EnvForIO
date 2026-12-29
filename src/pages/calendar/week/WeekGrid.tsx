/**
 * The week as hours. On top each day with what has no time (its cell as in
 * the other views), below the hours with events and tasks as blocks. 8 to 20
 * o'clock are in sight at first, or from the first block of the morning when one is earlier;
 * the hours are as tall as that takes. Their numbers stand in the page's
 * margin and the scrollbar beside the days, so they stay under their names.
 */
import { useLayoutEffect, useRef, useState } from 'react'
import { useScaled } from '@/hooks/use-scaled'
import type { CalendarEvent, Task } from '@/lib/tauri-bindings'
import { usePlaceTask } from '@/api/calendar'
import type { DayMark } from '@/pages/submissions/around/marks'
import { DayCell } from '../DayCell'
import { DayHours } from './DayHours'
import { DAY, isWholeDay, taskSpan, eventSpan, type Block } from './lay-out'

const FROM = 8 // o'clock
const EARLIEST = 6
const HOURS = 12 // in sight
const ABOVE = 10 // px, for the first hour's number
const MOST_ON_TOP = 5 // chips; more are behind "+3 more"

interface Props {
  days: string[]
  today: string
  eventsOn: (date: string) => CalendarEvent[]
  marksOn: (date: string) => DayMark[] // on top, also those with an hour
  tasksOn: (date: string) => Task[]
  notes: Map<string, string>
  overrides: Map<string, number>
  colors: Map<number, string>
  onOpen: (date: string) => void
}

export function WeekGrid({ days, today, eventsOn, tasksOn, ...props }: Props) {
  const { marksOn, notes, overrides, colors, onOpen } = props
  const place = usePlaceTask()
  const scroller = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(0) // of what is in sight, px
  const chip = useScaled(24) // with the space under it
  const head = useScaled(30) // a day's number and the space around
  const leastTop = useScaled(88) // as DayCell
  const least = useScaled(34)

  const isTimed = (task: Task, date: string) =>
    task.startTime !== null && task.scheduledDate === date
  const week = days.map(date => {
    const its = eventsOn(date)
    const tasks = tasksOn(date)
    const blocks: Block[] = [
      ...its
        .filter(event => !isWholeDay(event))
        .map(event => ({ event, ...eventSpan(event, date) })),
      ...tasks
        .filter(task => isTimed(task, date))
        .map(task => ({ task, ...taskSpan(task) })),
    ]
    return {
      date,
      blocks,
      marks: marksOn(date),
      events: its.filter(isWholeDay),
      tasks: tasks.filter(task => !isTimed(task, date)),
    }
  })
  const most = Math.max(
    ...week.map(d => d.marks.length + d.events.length + d.tasks.length)
  )
  const hasNote = days.some(date => notes.has(date))
  const lines = Math.min(MOST_ON_TOP, most + (hasNote ? 1 : 0))
  const top = Math.max(leastTop, head + chip * lines)
  const hour = Math.max(least, Math.floor((height - top) / HOURS))

  // From the first block, if that is before 8. One at night is not worth
  // showing the night of the whole week.
  const first = Math.min(
    FROM,
    ...week
      .flatMap(d => d.blocks.map(b => Math.floor(b.start / 60)))
      .filter(at => at >= EARLIEST)
  )
  const [monday] = days
  useLayoutEffect(() => {
    const element = scroller.current
    if (!element) return
    const measure = () => setHeight(element.clientHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    scroller.current?.scrollTo({ top: Math.max(0, first * hour - ABOVE) })
  }, [monday, first, hour])

  return (
    <div
      ref={scroller}
      className="-ms-(--page-pad) -me-2.5 min-h-0 flex-1 overflow-x-hidden overflow-y-auto ps-(--page-pad) [scrollbar-gutter:stable]"
    >
      <div
        className="sticky top-0 z-10 -ms-(--page-pad) grid grid-cols-7 gap-x-2 bg-background ps-(--page-pad)"
        style={{ height: top }}
      >
        {week.map(({ date, events: whole, tasks, marks }) => (
          <DayCell
            key={date}
            date={date}
            today={today}
            outside={false}
            tall={false}
            tasks={tasks}
            events={whole}
            marks={marks}
            note={notes.get(date)}
            override={overrides.get(date)}
            colors={colors}
            onOpen={onOpen}
            onDropTask={id => place.mutate({ id, date, start: null })}
          />
        ))}
      </div>
      <div
        className="relative grid grid-cols-7 gap-x-2"
        style={{ height: hour * 24 }}
      >
        {Array.from({ length: DAY / 60 - 1 }, (_, i) => (
          <div
            key={i}
            aria-hidden
            className="absolute -start-6 w-4.5 -translate-y-1/2 text-end text-2xs text-muted-foreground tabular-nums"
            style={{ top: (i + 1) * hour }}
          >
            {i + 1}
          </div>
        ))}
        {week.map(({ date, blocks }) => (
          <DayHours
            key={date}
            date={date}
            days={days}
            isToday={date === today}
            blocks={blocks}
            hour={hour}
            colors={colors}
            onOpen={onOpen}
          />
        ))}
      </div>
    </div>
  )
}
