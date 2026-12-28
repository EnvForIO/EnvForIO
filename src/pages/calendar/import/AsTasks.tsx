/**
 * Events and to-dos of a file as tasks: each is picked, and planned for its
 * day with its time and length. One that is a task already says so; picked
 * again, the task moves to where the event is now.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { usePutEventTasks } from '@/api/calendars'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DialogFooter } from '@/components/ui/dialog'
import { useUndoAndTell } from '@/hooks/use-undo-toast'
import { notice } from '@/lib/notice'
import type { IcsItem, IcsPreview } from '@/lib/tauri-bindings'
import { useIcsImport } from '@/store/ics-import-store'
import { eventTask } from '../event/event-task'
import { dayText, spanLabel } from '../events'

const FEW = 10 // so many are likely all wanted

/** Day and time of a row; of a to-do without a start its due day. */
function when(item: IcsItem, t: TFunction): [string, string] {
  const { startMs, endMs, dueMs, allDay } = item
  const at = startMs ?? dueMs
  if (at === null) return ['', '']
  const span = { startMs: at, endMs: endMs ?? at, allDay }
  return [dayText(at), startMs === null ? t('import.due') : spanLabel(span)]
}

export function AsTasks({ preview }: { preview: IcsPreview }) {
  const { t } = useTranslation()
  const { items, leftOut } = preview
  const put = usePutEventTasks()
  const undo = useUndoAndTell()
  const next = useIcsImport(state => state.next)
  const [picked, setPicked] = useState(
    () =>
      new Set(
        items
          .filter(item => item.taskId === null)
          .filter(item => item.isTodo || items.length <= FEW)
          .map(item => item.key)
      )
  )
  const isAll = picked.size === items.length

  const toggle = (key: string) => {
    const now = new Set(picked)
    if (!now.delete(key)) now.add(key)
    setPicked(now)
  }

  const add = () => {
    const name = preview.name || preview.fileName
    const tasks = items
      .filter(item => picked.has(item.key))
      .map(item => eventTask(item, name, t))
    put.mutate(tasks, {
      onSuccess: change => {
        next()
        notice(t('import.tasksDone', { count: tasks.length }), {
          action:
            change === null
              ? undefined
              : { label: t('undo.undo'), onClick: () => undo(change) },
        })
      },
      onError: e => toast.error(errorText(e)),
    })
  }

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <p className="text-xs text-muted-foreground">
        {t(preview.events > 0 ? 'import.tasksHint' : 'import.todosHint')}
      </p>
      <div className="-mx-2 flex min-h-24 flex-col overflow-y-auto">
        {items.map(item => {
          const [day, time] = when(item, t)
          return (
            <label
              key={item.key}
              className="flex shrink-0 items-center gap-3 rounded-md px-2 py-1.5 text-ui hover:bg-accent"
            >
              <Checkbox
                checked={picked.has(item.key)}
                onCheckedChange={() => toggle(item.key)}
              />
              <span className="w-24 shrink-0 text-xs text-muted-foreground">
                {day}
              </span>
              <span className="w-24 shrink-0 text-xs text-muted-foreground tabular-nums">
                {time}
              </span>
              <span className="min-w-0 flex-1 truncate">{item.title}</span>
              {item.taskId !== null && (
                <span className="shrink-0 text-xs text-muted-foreground">
                  {t('import.isTask')}
                </span>
              )}
            </label>
          )
        })}
      </div>
      {leftOut > 0 && (
        <p className="text-xs text-muted-foreground">
          {t('import.leftOut', { count: leftOut })}
        </p>
      )}
      <DialogFooter className="items-center">
        <Button
          variant="ghost"
          className="-ms-4 me-auto"
          onClick={() =>
            setPicked(new Set(isAll ? [] : items.map(item => item.key)))
          }
        >
          {isAll ? t('import.none') : t('import.all')}
        </Button>
        <Button variant="ghost" onClick={next}>
          {t('import.cancel')}
        </Button>
        <Button
          disabled={picked.size === 0}
          loading={put.isPending}
          onClick={add}
        >
          {picked.size === 0
            ? t('import.addNone')
            : t('import.addTasks', { count: picked.size })}
        </Button>
      </DialogFooter>
    </div>
  )
}
