/**
 * Todos of an idea. They are ordinary tasks: a day and an estimate can be
 * typed with them ("plot the weights fri 2h"), and a click opens one with all
 * a task has. What is done is folded.
 */
import { useTranslation } from 'react-i18next'
import { useDeleteIdeaTodo } from '@/api/ideas'
import { useToday } from '@/api/tasks'
import { TaskCheck } from '@/components/TaskCheck'
import { useGlide } from '@/hooks/use-glide'
import { useDeleteAndOfferUndo } from '@/hooks/use-undo-toast'
import { formatMinutes } from '@/lib/duration'
import type { IdeaTodo } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { dateWith, fullDate, isOverdue } from '@/pages/tasks/dates'
import { TaskAddRow } from '@/pages/tasks/TaskAddRow'
import { useSetDone } from '@/pages/tasks/useSetDone'
import { useUIStore } from '@/store/ui-store'
import { AddLine, Part, RemoveButton, Rest } from './Part'
import { lineKey, type Line, split } from './parts'

const SHOWN = 8

export function IdeaTodos({
  ideaId,
  todos,
  line,
}: {
  ideaId: number
  todos: IdeaTodo[] // open ones first
  line: Line
}) {
  const { t } = useTranslation()
  const list = useGlide<HTMLDivElement>(ideaId)
  if (todos.length === 0 && line.focus === null) return null

  const open = todos.filter(todo => !todo.done)
  const done = todos.filter(todo => todo.done)
  const [shown, more] = split(open, SHOWN)
  const row = (todo: IdeaTodo) => <Todo key={todo.id} todo={todo} />

  return (
    <Part
      name="todos"
      title={t('ideas.section.todos')}
      note={open.length > 0 ? String(open.length) : undefined}
      onAdd={line.open}
    >
      {line.focus !== null && (
        <AddLine focus={line.focus} onEmpty={line.close}>
          <TaskAddRow
            ideaId={ideaId}
            keepAs={lineKey(ideaId, 'todos')}
            readsEstimate
            placeholder={t('ideas.addTodo')}
          />
        </AddLine>
      )}
      <div ref={list} className="flex flex-col">
        {shown.map(row)}
        {more.length > 0 && (
          <Rest label={t('ideas.more', { count: more.length })}>
            {more.map(row)}
          </Rest>
        )}
        {done.length > 0 && (
          <Rest label={t('ideas.todosDone', { count: done.length })}>
            {done.map(row)}
          </Rest>
        )}
      </div>
    </Part>
  )
}

function Todo({ todo }: { todo: IdeaTodo }) {
  const { t } = useTranslation()
  const today = useToday()
  const setDone = useSetDone()
  const remove = useDeleteIdeaTodo()
  const offerUndo = useDeleteAndOfferUndo()
  const selectTask = useUIStore(state => state.selectTask)
  const isOpenBeside = useUIStore(state => state.selectedTaskId === todo.id)
  const { title, done, dueDate, estimateMinutes } = todo
  const date = dueDate ?? todo.scheduledDate
  const isLate = !done && isOverdue(dueDate, today)

  return (
    <div data-glide={todo.id} className="group relative">
      <div
        className={cn(
          '-mx-2 flex min-h-8 items-center gap-3 rounded-md px-2 hover:bg-accent',
          isOpenBeside && 'bg-selected hover:bg-selected'
        )}
      >
        <TaskCheck
          title={title}
          done={done}
          isLarge
          onChange={isDone => setDone(todo, isDone)}
        />
        <button
          type="button"
          onClick={() => selectTask(todo.id)}
          className={cn(
            'min-w-0 flex-1 self-stretch py-1.5 text-start text-ui',
            done && 'text-muted-foreground line-through'
          )}
        >
          <span className="line-clamp-2 break-words">{title}</span>
        </button>
        <span
          {...tip(date ? fullDate(date) : undefined)}
          className="flex shrink-0 gap-3 text-xs text-muted-foreground tabular-nums"
        >
          {estimateMinutes !== null && (
            <span>{formatMinutes(estimateMinutes)}</span>
          )}
          {date && (
            <span className={cn(isLate && 'text-destructive')}>
              {dateWith(t, dueDate ? 'due' : 'doOn', date, today)}
            </span>
          )}
        </span>
      </div>
      <RemoveButton
        label={t('ideas.deleteTodo')}
        onClick={() => offerUndo(title, remove.mutateAsync(todo.id))}
      />
    </div>
  )
}
