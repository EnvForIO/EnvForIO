/**
 * A task among the hours of the week: drag it to another time or day, or
 * move it with Shift and the arrow keys (a quarter of an hour, a day). A
 * click opens its details.
 */
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { usePlaceTask } from '@/api/calendar'
import type { Task } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { useDeadlineOf } from '@/pages/submissions/around/use-marks'
import { useUIStore } from '@/store/ui-store'
import { endTaskDrag, PALE_WHILE_DRAGGED, startTaskDrag } from '../drag-task'
import { BLOCK } from './block'
import { BlockText } from './BlockText'
import { endDrag, startDrag } from './dragged'
import { DAY, STEP, taskMinutes, taskSpan, timeOf } from './lay-out'

const MOVES: Record<string, [minutes: number, days: number]> = {
  ArrowUp: [-STEP, 0],
  ArrowDown: [STEP, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
}

/** The task just moved to another day by key: its block is a new one there,
 *  and takes the focus along. */
let followed: number | null = null

export function TaskBlock({
  task,
  date,
  days,
  color,
  style,
}: {
  task: Task
  date: string
  days: string[]
  color: string | undefined // the project's
  style: React.CSSProperties & { height: number }
}) {
  const { t } = useTranslation()
  const place = usePlaceTask()
  const deadline = useDeadlineOf(task.id)
  const selectTask = useUIStore(state => state.selectTask)
  const block = useRef<HTMLButtonElement>(null)
  const { start } = taskSpan(task)
  const time =
    task.startTime && task.endTime
      ? t('date.range', { from: task.startTime, to: task.endTime })
      : task.startTime

  useEffect(() => {
    if (followed !== task.id) return
    followed = null
    block.current?.focus()
  }, [task.id])

  const onKeyDown = (e: React.KeyboardEvent) => {
    const move = e.shiftKey ? MOVES[e.key] : undefined
    if (!move) return
    e.preventDefault()
    const day = days[days.indexOf(date) + move[1]]
    const to = start + move[0]
    if (!day || to < 0 || to >= DAY) return
    if (move[1] !== 0) followed = task.id
    place.mutate({ id: task.id, date: day, start: timeOf(to) })
  }

  return (
    <button
      ref={block}
      type="button"
      draggable
      {...tip([task.title, deadline, time].filter(Boolean).join('\n'))}
      onDragStart={e => {
        startTaskDrag(e, task)
        const { top } = e.currentTarget.getBoundingClientRect()
        startDrag(taskMinutes(task), e.clientY - top)
      }}
      onDragEnd={e => {
        endDrag()
        endTaskDrag(e)
      }}
      onClick={() => selectTask(task.id)}
      onDoubleClick={e => e.stopPropagation()}
      onKeyDown={onKeyDown}
      className={cn(
        BLOCK,
        PALE_WHILE_DRAGGED,
        task.doneAt !== null && 'text-muted-foreground line-through'
      )}
      style={{
        ...style,
        background: color
          ? `color-mix(in oklab, ${color} 16%, var(--background))`
          : 'color-mix(in oklab, var(--foreground) 7%, var(--background))',
      }}
    >
      <BlockText
        title={task.title}
        more={task.startTime ?? ''}
        height={style.height}
      />
    </button>
  )
}
