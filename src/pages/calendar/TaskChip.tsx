/**
 * A task on the calendar or in "To plan": drag it onto a day to
 * schedule it, click it to open the details pane. Where there is little room
 * the title has the line to itself and the estimate is in the tooltip. It has
 * no fill: a ring in the project's color, as elsewhere a dot, or the due mark.
 * Only what lasts all day is a filled bar (`EventChip`).
 */
import { CalendarIcon } from 'lucide-react'
import type { Task } from '@/lib/tauri-bindings'
import { formatMinutes } from '@/lib/duration'
import { cn } from '@/lib/utils'
import { useDeadlineOf } from '@/pages/submissions/around/use-marks'
import { useUIStore } from '@/store/ui-store'
import { endTaskDrag, PALE_WHILE_DRAGGED, startTaskDrag } from './drag-task'
import type { DueMark } from './due'
import { tip } from '@/lib/tip'

interface Props {
  task: Task
  color: string | undefined // the project's colour, if any
  due?: DueMark // on its due day rather than its scheduled one: how near
  isRoomy?: boolean // two lines for the title
  hour?: string | null // when it stands for the deadline of a paper
  hasEstimate?: boolean // beside the title too, not only in the tooltip
}

const DUE_COLOR: Record<DueMark, string> = {
  late: 'text-destructive',
  soon: 'text-soon',
  later: 'text-muted-foreground',
}

export function TaskChip({
  task,
  color,
  due,
  isRoomy = false,
  hour = null,
  hasEstimate = false,
}: Props) {
  const selectTask = useUIStore(state => state.selectTask)
  const deadline = useDeadlineOf(task.id)
  const done = task.doneAt !== null
  const estimate =
    task.estimateMinutes === null ? null : formatMinutes(task.estimateMinutes)

  return (
    <button
      type="button"
      draggable
      {...tip([task.title, deadline, estimate].filter(Boolean).join('\n'))}
      onDragStart={e => startTaskDrag(e, task)}
      onDragEnd={endTaskDrag}
      onClick={e => {
        e.stopPropagation()
        selectTask(task.id)
      }}
      className={cn(
        'flex w-full shrink-0 gap-1 rounded-sm pe-1 text-start text-2xs hover:bg-accent',
        PALE_WHILE_DRAGGED,
        isRoomy ? 'min-h-5.5 py-[3px]' : 'h-5.5 items-center',
        done && 'text-muted-foreground line-through'
      )}
    >
      {due ? (
        <CalendarIcon
          className={cn(
            'size-3 shrink-0',
            isRoomy && 'mt-[3px]',
            DUE_COLOR[due]
          )}
        />
      ) : (
        <span
          className={cn(
            'mx-px size-2.5 shrink-0 rounded-full border-2',
            isRoomy && 'mt-1'
          )}
          style={{ borderColor: color ?? 'var(--input)' }}
        />
      )}
      <span className={isRoomy ? 'line-clamp-2 break-words' : 'truncate'}>
        {hour && (
          <span className="text-muted-foreground tabular-nums">{hour} </span>
        )}
        {task.title}
      </span>
      {hasEstimate && estimate && (
        <span className="ms-auto shrink-0 ps-1 text-muted-foreground">
          {estimate}
        </span>
      )}
    </button>
  )
}
