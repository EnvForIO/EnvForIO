/**
 * The hours of one day in the week view: its blocks, the present time as a
 * line, and a place to drop tasks on, which shows where one would go.
 */
import { useState } from 'react'
import { usePlaceTask } from '@/api/calendar'
import { useNow } from '@/hooks/useNow'
import { TASK_DRAG_TYPE } from '../drag-task'
import { dragged } from './dragged'
import { EventBlock } from './EventBlock'
import { DAY, MOST, sideBySide, STEP, timeOf, type Block } from './lay-out'
import { MoreBlock } from './MoreBlock'
import { TaskBlock } from './TaskBlock'

interface Props {
  date: string
  days: string[] // the whole week, for moving a task by key
  isToday: boolean
  blocks: Block[]
  hour: number // px
  colors: Map<number, string>
  onOpen: (date: string) => void
}

export function DayHours({ date, days, isToday, ...props }: Props) {
  const { blocks, hour, colors, onOpen } = props
  const place = usePlaceTask()
  const [target, setTarget] = useState<number | null>(null) // minutes
  const px = (minutes: number) => (minutes / 60) * hour
  const { shown, rest } = sideBySide(blocks)

  /** Where the block's top would be, on a quarter of an hour. */
  const under = (e: React.DragEvent) => {
    const top = e.currentTarget.getBoundingClientRect().top
    const minutes = ((e.clientY - top - dragged.grab) / hour) * 60
    const last = DAY - STEP
    return Math.min(last, Math.max(0, Math.round(minutes / STEP) * STEP))
  }

  return (
    <div
      className="relative min-w-0"
      onDoubleClick={() => onOpen(date)}
      onDragOver={e => {
        if (!e.dataTransfer.types.includes(TASK_DRAG_TYPE)) return
        e.preventDefault()
        setTarget(under(e))
      }}
      onDragLeave={e => {
        // Not when only another block is under the pointer now.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setTarget(null)
      }}
      onDrop={e => {
        const id = Number(e.dataTransfer.getData(TASK_DRAG_TYPE))
        setTarget(null)
        if (!id) return
        e.preventDefault()
        place.mutate({ id, date, start: timeOf(under(e)) })
      }}
    >
      {Array.from({ length: DAY / 60 - 1 }, (_, i) => (
        <div
          key={i}
          aria-hidden
          className="pointer-events-none absolute inset-x-0 border-t"
          style={{ top: px((i + 1) * 60) }}
        />
      ))}
      {shown.map(block => {
        const { start, end, column, columns, isWide, event, task } = block
        const from = column / columns
        const width = isWide ? 1 - from : 1 / columns
        const style = {
          top: px(start),
          height: Math.max(px(end - start), 20) - 1,
          insetInlineStart: `${from * 100}%`,
          width: `calc(${width * 100}% - 1px)`,
        }
        if (event)
          return (
            <EventBlock
              key={`e${event.id}`}
              event={event}
              date={date}
              style={style}
            />
          )
        return (
          task && (
            <TaskBlock
              key={task.id}
              task={task}
              date={date}
              days={days}
              color={
                task.projectId === null ? undefined : colors.get(task.projectId)
              }
              style={style}
            />
          )
        )
      })}
      {rest.map(({ start, end, blocks: more }) => (
        <MoreBlock
          key={start}
          date={date}
          blocks={more}
          colors={colors}
          style={{
            top: px(start),
            height: px(end - start) - 1,
            insetInlineStart: `${100 - 100 / MOST}%`,
            width: `calc(${100 / MOST}% - 1px)`,
          }}
        />
      ))}
      {target !== null && (
        <div
          className="pointer-events-none absolute inset-x-0 z-5 rounded-sm bg-selected px-1.5 text-2xs text-selected-text tabular-nums"
          style={{ top: px(target), height: px(dragged.minutes) }}
        >
          {timeOf(target)}
        </div>
      )}
      {isToday && <NowLine px={px} />}
    </div>
  )
}

function NowLine({ px }: { px: (minutes: number) => number }) {
  const now = new Date(useNow())
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 z-5 h-0.5 bg-primary"
      style={{ top: px(now.getHours() * 60 + now.getMinutes()) - 1 }}
    >
      <span className="absolute -start-1 -top-[3px] size-2 rounded-full bg-primary" />
    </div>
  )
}
