/**
 * A task's subtasks in the details pane: tick one, open it (it is a full
 * task with its own dates, estimate and timer), or add one with an
 * optional estimate ("1h30m").
 * The parent's estimate is a budget: subtasks without one share what the
 * estimated ones leave of it.
 */
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PlusIcon } from 'lucide-react'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { useAddSubtask, useSubtasks, useToday } from '@/api/tasks'
import { FieldNote } from '@/components/FieldNote'
import { TaskCheck } from '@/components/TaskCheck'
import { useGlide } from '@/hooks/use-glide'
import { inputProps, stepOnArrows, useField } from '@/hooks/use-field'
import { checkMinutes } from '@/lib/checks'
import { formatMinutes } from '@/lib/duration'
import { isEnter } from '@/lib/keys'
import { tip } from '@/lib/tip'
import type { Task } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/store/ui-store'
import { fullDate, shortDate } from './dates'
import { useSetDone } from './useSetDone'

export function TaskSubtasks({ task }: { task: Task }) {
  const { t } = useTranslation()
  const { data: subtasks = [] } = useSubtasks(task.id)
  const addSubtask = useAddSubtask()
  const setDone = useSetDone()
  const today = useToday()
  const selectTask = useUIStore(state => state.selectTask)
  const [title, setTitle] = useState('')
  const list = useGlide<HTMLElement>(task.id)
  const [typed, setEstimate] = useState('')
  const estimate = useField(typed, setEstimate, checkMinutes)
  const noteId = useId()

  const add = () => {
    if (title.trim() === '' || !estimate.commit()) return
    addSubtask.mutate(
      { parentId: task.id, title, estimate: typed.trim() || null },
      {
        onSuccess: () => (setTitle(''), setEstimate('')),
        onError: error => toast.error(errorText(error)),
      }
    )
  }

  return (
    <section ref={list} className="flex flex-col gap-0.5">
      <h2 className="text-xs text-muted-foreground">
        {subtasks.length === 0
          ? t('tasks.subtasks')
          : t('tasks.subtasksHeading', {
              done: task.subtasksDone,
              total: task.subtaskCount,
            })}
      </h2>
      {subtasks.map(subtask => {
        const done = subtask.doneAt !== null
        const date = subtask.dueDate ?? subtask.scheduledDate
        return (
          <div
            key={subtask.id}
            data-glide={subtask.id}
            className="-mx-2 flex items-center gap-2 rounded-md px-2 py-1 hover:bg-accent/60"
          >
            <TaskCheck
              title={subtask.title}
              done={done}
              onChange={checked => setDone(subtask, checked)}
            />
            <button
              type="button"
              onClick={() => selectTask(subtask.id)}
              className={cn(
                'min-w-0 flex-1 truncate text-start text-sm',
                done && 'text-muted-foreground line-through'
              )}
            >
              {subtask.title}
            </button>
            <span
              {...tip(date ? fullDate(date) : undefined)}
              className="shrink-0 text-xs text-muted-foreground tabular-nums"
            >
              {[
                date && shortDate(date, today),
                subtask.estimateMinutes !== null &&
                  formatMinutes(subtask.estimateMinutes),
              ]
                .filter(Boolean)
                .join('  ')}
            </span>
          </div>
        )
      })}
      <div className="flex items-center gap-2">
        <PlusIcon className="size-4 shrink-0 text-muted-foreground" />
        <input
          value={title}
          onChange={e => setTitle(e.target.value)}
          onKeyDown={e => isEnter(e) && add()}
          placeholder={t('tasks.addSubtask')}
          aria-label={t('tasks.addSubtask')}
          className="h-8 min-w-0 flex-1 bg-transparent text-sm outline-none"
        />
        <input
          {...inputProps(estimate, noteId)}
          onKeyDown={e => {
            if (isEnter(e)) add()
            else stepOnArrows(e, estimate)
          }}
          placeholder={t('projects.estimatePlaceholder')}
          aria-label={t('tasks.estimate')}
          size={8} // where field-sizing is unknown
          className="field-sizing-content h-8 w-auto max-w-40 min-w-20 bg-transparent text-end text-sm outline-none"
        />
      </div>
      <FieldNote id={noteId} className="text-end">
        {estimate.problem && t(estimate.problem)}
      </FieldNote>
    </section>
  )
}
