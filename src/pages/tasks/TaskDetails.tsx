/**
 * Everything about the selected task, laid out like a page: its title, its
 * properties, the note, subtasks and the timer. Text saves when it loses
 * focus, or when the pane goes away; choices save at once.
 */
import { keepPreviousData } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import {
  CornerLeftUpIcon,
  LightbulbIcon,
  PinIcon,
  StarIcon,
  SunIcon,
  Trash2Icon,
  type LucideIcon,
} from 'lucide-react'
import { XIcon } from '@/components/marks'
import { useIdea } from '@/api/ideas'
import { useSaveTask, useTask } from '@/api/tasks'
import { MarkdownNotes } from '@/components/MarkdownNotes'
import { PAGE_TEXT } from '@/components/quiet-control'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useDraft } from '@/hooks/use-draft'
import { isEnter } from '@/lib/keys'
import type { Task } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { TimerSection } from '@/pages/timer/TimerSection'
import { useUIStore } from '@/store/ui-store'
import { rowOf } from './row-focus'
import { TaskProperties } from './TaskProperties'
import { TaskSubtasks } from './TaskSubtasks'
import { useDetailsMotion } from './use-details-motion'
import { useTaskActions } from './useTaskActions'
import { fullMoment, inText, shortDay } from '@/lib/day-label'
import { tip } from '@/lib/tip'

/** The pane itself, beside a task list or over any other page (frame.css). */
export function TaskDetailsPane() {
  const { t } = useTranslation()
  const selectedTaskId = useUIStore(state => state.selectedTaskId)
  const selectTask = useUIStore(state => state.selectTask)
  // Fetched by id, so the pane works from any list, project or the calendar,
  // and stays open when an edit moves the task out of the current list.
  // Until the next task is read, the pane keeps the one before it, which still
  // saves to itself.
  const { data } = useTask(selectedTaskId, keepPreviousData)
  const task = selectedTaskId === null ? undefined : data
  const pane = useDetailsMotion(task?.id)

  const onKeyDown = (e: React.KeyboardEvent) => {
    // An open menu or calendar has taken this Escape, or an input method.
    if (e.key !== 'Escape' || e.defaultPrevented) return
    if (e.nativeEvent.isComposing) return
    e.preventDefault()
    const row =
      (task && (rowOf(task.id) ?? (task.parentId && rowOf(task.parentId)))) ||
      null
    selectTask(null)
    row?.focus()
  }

  return (
    <aside
      ref={pane}
      data-task-details
      tabIndex={-1} // so that Enter on a row can bring the keyboard here
      aria-label={t('tasks.details')}
      onKeyDown={onKeyDown}
      className="app-details flex flex-col outline-none"
    >
      {task ? (
        // Keyed by id so the text drafts reset when another task is selected.
        <Details key={task.id} task={task} />
      ) : (
        selectedTaskId === null && (
          <p className="p-6 text-center text-sm text-muted-foreground">
            {t('tasks.nothingSelected')}
          </p>
        )
      )}
    </aside>
  )
}

/** Where the task belongs: a todo's idea, a subtask's task. */
function Origin({
  icon: Icon,
  label,
  title,
  onOpen,
}: {
  icon: LucideIcon
  label: string
  title: string
  onOpen: () => void
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-w-0 items-center gap-1.5 self-start text-start text-xs text-muted-foreground hover:text-foreground"
    >
      <Icon className="size-3.5 shrink-0" />
      <span className="shrink-0">{label}</span>
      <span className="truncate font-medium text-foreground hover:underline">
        {title}
      </span>
    </button>
  )
}

function Details({ task }: { task: Task }) {
  const { t } = useTranslation()
  const selectTask = useUIStore(state => state.selectTask)
  const openIdea = useUIStore(state => state.openIdea)
  const { data: idea } = useIdea(task.ideaId)
  const save = useSaveTask(task.id)
  const actions = useTaskActions(task)
  // A task needs a title: left empty, the last one comes back.
  const title = useDraft(task.title, async text =>
    text.trim() === '' ? true : save({ title: text })
  )
  const { parentId, parentTitle } = task
  const created = Date.parse(task.createdAt)

  return (
    <div className="flex h-full flex-col gap-4 overflow-x-hidden overflow-y-auto p-5 pt-3">
      <div className="-mx-2 -mb-2 flex items-center gap-1">
        <Toggle
          icon={SunIcon}
          on={actions.inMyDay}
          label={
            actions.inMyDay ? t('tasks.removeFromMyDay') : t('tasks.addToMyDay')
          }
          onClick={actions.toggleMyDay}
        />
        <Toggle
          icon={StarIcon}
          on={task.isImportant}
          label={
            task.isImportant
              ? t('tasks.unmarkImportant')
              : t('tasks.markImportant')
          }
          onClick={actions.toggleStar}
        />
        {/* A subtask keeps its place under its parent, so it has no pin. */}
        {parentId === null && (
          <Toggle
            icon={PinIcon}
            on={task.isPinned}
            label={task.isPinned ? t('tasks.unpin') : t('tasks.pin')}
            onClick={actions.togglePin}
          />
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          className="ms-auto"
          onClick={() => selectTask(null)}
          title={t('tasks.closeDetails')}
          aria-label={t('tasks.closeDetails')}
        >
          <XIcon className="size-4" />
        </Button>
      </div>

      <div className="flex flex-col gap-1.5">
        {/* A textarea only so that a long title wraps: it stays one line. */}
        <Textarea
          rows={1}
          value={title.value}
          onChange={e => title.change(e.target.value.replace(/\s*\n\s*/g, ' '))}
          onKeyDown={e => {
            if (!isEnter(e)) return
            e.preventDefault()
            e.currentTarget.blur()
          }}
          onBlur={title.commit}
          className={cn(
            PAGE_TEXT,
            'min-h-8 py-0.5 text-lg leading-snug font-semibold md:text-lg'
          )}
          aria-label={t('tasks.title')}
        />
        {idea && (
          <Origin
            icon={LightbulbIcon}
            label={t('tasks.fromIdea')}
            title={idea.title}
            onOpen={() => openIdea(idea.id, 'todos')}
          />
        )}
        {parentId !== null && parentTitle !== null && (
          <Origin
            icon={CornerLeftUpIcon}
            label={t('tasks.subtaskOf')}
            title={parentTitle}
            onOpen={() => selectTask(parentId)}
          />
        )}
      </div>

      <TaskProperties task={task} />

      {/* With links that can be followed, as "Read today" puts one here. */}
      <MarkdownNotes
        saved={task.note}
        onSave={note => save({ note })}
        placeholder={t('tasks.addNote')}
        className="-mx-2! rounded-md hover:bg-accent [--note-edge:0.5rem]"
      />

      {/* One level deep: a subtask has no subtasks of its own. */}
      {parentId === null && <TaskSubtasks task={task} />}

      <TimerSection task={task} />

      <div className="mt-auto flex items-center justify-between text-xs text-muted-foreground">
        <span {...tip(fullMoment(created))}>
          {t('tasks.createdOn', {
            date: inText(shortDay(new Date(created), new Date())),
          })}
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          className="-me-2"
          title={t('tasks.delete')}
          aria-label={t('tasks.delete')}
          onClick={actions.remove}
        >
          <Trash2Icon className="size-4" />
        </Button>
      </div>
    </div>
  )
}

function Toggle({
  icon: Icon,
  on,
  label,
  onClick,
}: {
  icon: LucideIcon
  on: boolean
  label: string // what a click does
  onClick: () => void
}) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      title={label}
      aria-label={label}
      onClick={onClick}
    >
      <Icon className={cn('size-4', on && 'fill-primary text-primary')} />
    </Button>
  )
}
