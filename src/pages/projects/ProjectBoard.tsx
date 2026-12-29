/**
 * A project as a board: To do, Doing and Done columns. Drag a card to another column to move it;
 * Doing is set by dragging or by starting the task's timer, Done completes
 * the task. Click a card to open its details; "To do" has an add box. The
 * three columns scroll as one, with the bar at the page's edge.
 */
import { useTranslation } from 'react-i18next'
import { ListChecksIcon, TimerIcon } from 'lucide-react'
import { CheckIcon } from '@/components/marks'
import { useSetTaskStage, useToday } from '@/api/tasks'
import { formatMinutes } from '@/lib/duration'
import type { Module, Task, TaskStage } from '@/lib/tauri-bindings'
import { useDropTarget } from '@/hooks/useDropTarget'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/store/ui-store'
import { dateWith, fullDate, isOverdue } from '@/pages/tasks/dates'
import { TaskAddRow } from '@/pages/tasks/TaskAddRow'
import { TaskMenu } from '@/pages/tasks/TaskMenu'
import { useSetDone } from '@/pages/tasks/useSetDone'
import { tip } from '@/lib/tip'
import { inColumn } from './board'

const STAGES: TaskStage[] = ['Todo', 'Doing', 'Done']
const STAGE_COLOR: Record<TaskStage, string> = {
  Todo: 'var(--muted-foreground)',
  Doing: 'var(--primary)',
  Done: 'var(--finished)',
}
const DRAG_TYPE = 'application/x-envforio-board-task'

export function ProjectBoard({
  projectId,
  modules,
  tasks,
}: {
  projectId: number
  modules: Module[]
  tasks: Task[]
}) {
  const moduleName = new Map(modules.map(m => [m.id, m.name]))
  return (
    <div className="-mx-2 grid min-h-full flex-1 grid-cols-3 gap-2 pb-6">
      {STAGES.map(stage => (
        <Column
          key={stage}
          stage={stage}
          projectId={projectId}
          tasks={inColumn(tasks, modules, stage)}
          all={tasks}
          moduleName={moduleName}
        />
      ))}
    </div>
  )
}

function Column({
  stage,
  projectId,
  tasks,
  all,
  moduleName,
}: {
  stage: TaskStage
  projectId: number
  tasks: Task[]
  all: Task[] // the other columns' too, to know a dropped card
  moduleName: Map<number, string>
}) {
  const { t } = useTranslation()
  const setStage = useSetTaskStage()
  const setDone = useSetDone()
  const { dropping, handlers } = useDropTarget(DRAG_TYPE, id => {
    const task = all.find(x => x.id === id)
    // Dropped on Done: finished like anywhere else, with Undo.
    if (stage === 'Done' && task) setDone(task, true)
    else setStage.mutate({ id, stage })
  })

  return (
    <section
      {...handlers}
      className={cn(
        'flex min-w-0 flex-col gap-2 overflow-clip rounded-lg bg-background p-2 pt-0',
        // Without transparency: the head has the same ground, over the cards.
        dropping &&
          'bg-[color-mix(in_oklab,var(--selected)_60%,var(--background))]'
      )}
    >
      <header className="sticky top-0 z-10 flex items-center gap-2 bg-inherit px-2.5 py-2 text-sm font-medium">
        <span
          className="size-2 rounded-full"
          style={{ background: STAGE_COLOR[stage] }}
        />
        {t(`projects.stage.${stage}`)}
        <span className="text-xs font-normal text-muted-foreground">
          {tasks.length}
        </span>
      </header>
      <div className="flex flex-1 flex-col gap-2">
        {tasks.map(task => (
          <Card
            key={task.id}
            task={task}
            module={
              task.moduleId === null ? null : moduleName.get(task.moduleId)
            }
          />
        ))}
        {stage === 'Doing' && tasks.length === 0 && (
          <p className="px-2.5 text-xs text-muted-foreground">
            {t('projects.doingEmpty')}
          </p>
        )}
        {stage === 'Todo' && (
          <TaskAddRow
            projectId={projectId}
            placeholder={t('projects.addTask')}
          />
        )}
      </div>
    </section>
  )
}

function Card({ task, module }: { task: Task; module?: string | null }) {
  const { t } = useTranslation()
  const selected = useUIStore(state => state.selectedTaskId === task.id)
  const selectTask = useUIStore(state => state.selectTask)
  const today = useToday()
  const done = task.doneAt !== null
  const facts = [
    task.estimateMinutes !== null && {
      icon: TimerIcon,
      text: formatMinutes(task.estimateMinutes),
    },
    task.subtaskCount > 0 && {
      icon: ListChecksIcon,
      text: `${task.subtasksDone}/${task.subtaskCount}`,
    },
  ].filter(f => f !== false)

  return (
    <TaskMenu task={task}>
      <button
        type="button"
        draggable
        onDragStart={e => {
          e.dataTransfer.setData(DRAG_TYPE, String(task.id))
          e.dataTransfer.effectAllowed = 'move'
        }}
        onClick={() => selectTask(task.id)}
        className={cn(
          'flex shrink-0 cursor-grab flex-col gap-1.5 rounded-md bg-muted p-2.5 text-start hover:bg-pressed active:cursor-grabbing',
          selected && 'bg-selected'
        )}
      >
        <span
          className={cn(
            'flex items-start gap-1.5 text-sm',
            done && 'text-muted-foreground line-through'
          )}
        >
          {done && (
            <CheckIcon className="mt-0.5 size-3.5 shrink-0 text-finished" />
          )}
          <span className="min-w-0 break-words">{task.title}</span>
        </span>
        {(module || task.dueDate || facts.length > 0) && (
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
            {module && <span className="max-w-full truncate">{module}</span>}
            {task.dueDate && (
              <span
                {...tip(fullDate(task.dueDate))}
                className={cn(
                  !done && isOverdue(task.dueDate, today) && 'text-destructive'
                )}
              >
                {dateWith(t, 'due', task.dueDate, today)}
              </span>
            )}
            {facts.map(({ icon: Icon, text }) => (
              <span key={text} className="flex items-center gap-1">
                <Icon className="size-3" />
                {text}
              </span>
            ))}
          </span>
        )}
      </button>
    </TaskMenu>
  )
}
