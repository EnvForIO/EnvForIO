/**
 * The bottom of My Day: open tasks with no day to do them on, soonest due
 * first. "Planned earlier, not done" were planned for a day that passed; they
 * are open to see, because they do not move to today by themselves. "To plan"
 * were never planned, and are folded. The calendar shows the same two groups.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon, ChevronRightIcon } from 'lucide-react'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { useScheduleTasks, useToPlan } from '@/api/calendar'
import { Button } from '@/components/ui/button'
import { useUndoAndTell } from '@/hooks/use-undo-toast'
import { notice } from '@/lib/notice'
import type { Task } from '@/lib/tauri-bindings'
import { SortableTasks } from './SortableTasks'

export function ToSchedule({ today }: { today: string }) {
  const { t } = useTranslation()
  const { earlier, never } = useToPlan()
  const scheduleTasks = useScheduleTasks()
  const undo = useUndoAndTell()

  const moveAll = () =>
    void scheduleTasks
      .mutateAsync({ ids: earlier.map(task => task.id), date: today })
      .then(
        change =>
          notice(t('tasks.movedToday', { count: earlier.length }), {
            action:
              change === null
                ? undefined
                : { label: t('undo.undo'), onClick: () => undo(change) },
          }),
        error => toast.error(errorText(error))
      )

  return (
    <>
      <Group
        title={t('tasks.plannedEarlier', { count: earlier.length })}
        tasks={earlier}
        startsOpen
      >
        <Button
          size="sm"
          variant="ghost"
          className="-me-2 ms-auto h-6 px-2 text-xs"
          onClick={moveAll}
        >
          {t('tasks.moveAllToday')}
        </Button>
      </Group>
      <Group
        title={t('tasks.toSchedule', { count: never.length })}
        tasks={never}
      />
    </>
  )
}

function Group({
  title,
  tasks,
  startsOpen = false,
  children,
}: {
  title: string
  tasks: Task[]
  startsOpen?: boolean
  children?: React.ReactNode // at the end of the heading
}) {
  const [open, setOpen] = useState(startsOpen)
  if (tasks.length === 0) return null
  const Arrow = open ? ChevronDownIcon : ChevronRightIcon
  return (
    <section className="mt-5 flex flex-col">
      <div
        data-glide={title.replace(/\d+/g, '')}
        className="mb-1 flex items-center"
      >
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex items-center gap-1 text-ui font-medium"
        >
          <Arrow className="size-4" />
          {title}
        </button>
        {children}
      </div>
      {open && (
        <SortableTasks
          tasks={tasks}
          view="MyDay"
          sortable={false}
          showProject
          planning
        />
      )}
    </section>
  )
}
