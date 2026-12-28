/**
 * "To plan": open tasks without a day, and over them those planned for a day
 * that passed, as on My Day. Drag one onto the calendar; drop a planned task
 * here to take it off the calendar. In a small window
 * it is folded to a strip at the edge, which still takes drops.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useScheduleTask, useToPlan } from '@/api/calendar'
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { IconButton } from '@/components/IconButton'
import { useMinWidth } from '@/hooks/use-min-width'
import { useDropTarget } from '@/hooks/useDropTarget'
import type { Task } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { TASK_DRAG_TYPE } from './drag-task'
import { TaskChip } from './TaskChip'
import { tip } from '@/lib/tip'

const FOLDED_BELOW = 1100 // px

export function UnscheduledPanel({ colors }: { colors: Map<number, string> }) {
  const { t } = useTranslation()
  const { earlier, never } = useToPlan()
  const scheduleTask = useScheduleTask()
  const { dropping, handlers } = useDropTarget(TASK_DRAG_TYPE, id =>
    scheduleTask.mutate({ id, date: null })
  )

  const isWide = useMinWidth(FOLDED_BELOW)
  const [chosen, setChosen] = useState<boolean | null>(null) // null: by width
  const isOpen = chosen ?? isWide
  const title = t('calendar.toSchedule', { count: never.length })

  const chips = (tasks: Task[]) =>
    tasks.map(task => (
      <TaskChip
        key={task.id}
        task={task}
        isRoomy
        hasEstimate
        color={task.projectId === null ? undefined : colors.get(task.projectId)}
      />
    ))

  if (!isOpen)
    return (
      <aside {...handlers} className="flex shrink-0 px-1.5 pb-3">
        <button
          type="button"
          aria-expanded={false}
          {...tip(t('calendar.unfold'))}
          onClick={() => setChosen(true)}
          className={cn(
            'flex w-7 flex-col items-center gap-2 rounded-md py-2 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground',
            dropping && 'bg-selected/60'
          )}
        >
          <ChevronLeftIcon className="size-4 shrink-0" />
          <span className="[writing-mode:vertical-rl]">{title}</span>
        </button>
      </aside>
    )

  return (
    <aside
      {...handlers}
      className={cn(
        'flex w-[clamp(14rem,19vw,22rem)] shrink-0 flex-col gap-1 overflow-y-auto ps-6 pe-(--page-pad) pb-3',
        dropping && 'bg-selected/60'
      )}
    >
      <div className="relative">
        <IconButton
          label={t('calendar.fold')}
          aria-expanded
          onClick={() => setChosen(false)}
          className="absolute end-0 top-0.5 text-muted-foreground hover:text-foreground"
        >
          <ChevronRightIcon className="size-4" />
        </IconButton>
        {earlier.length > 0 && (
          <section className="flex flex-col gap-1 pb-4">
            <h2 className="pe-6 text-ui font-semibold">
              {t('tasks.plannedEarlier', { count: earlier.length })}
            </h2>
            {chips(earlier)}
          </section>
        )}
        <section className="flex flex-col gap-1">
          <h2 className="pe-6 text-ui font-semibold">{title}</h2>
          <p className="text-xs text-muted-foreground">
            {t('calendar.dragHint')}
          </p>
          {chips(never)}
        </section>
      </div>
    </aside>
  )
}
