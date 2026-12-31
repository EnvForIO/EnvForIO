/**
 * One to-do of a note in My Day: a square box, its words, and the note and
 * section it is in. A click opens the note at that line. By keyboard the row
 * has the keys of a task, as far as they mean something here; the buttons are
 * for the mouse, and the right-click menu has them too.
 */
import { startTransition, useOptimistic } from 'react'
import { useTranslation } from 'react-i18next'
import {
  CalendarArrowUpIcon,
  CircleCheckIcon,
  FileTextIcon,
  SquareCheckIcon,
  SquareIcon,
  SunIcon,
} from 'lucide-react'
import { openNoteTodo } from '@/api/note-todos'
import { TaskCheck } from '@/components/TaskCheck'
import { Button } from '@/components/ui/button'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { inRow } from '@/i18n/words'
import { noteName } from '@/lib/note-path'
import type { NoteTodo, TodoChange } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { dateWith, fullDate, isOverdue, shortDate, tomorrowOf } from '../dates'
import { moveFocus } from '../row-focus'

interface Props {
  todo: NoteTodo
  today: string
  /** Its day has gone by: "Today" is offered, and the day is said. */
  isEarlier?: boolean
  tabStop: boolean
  onChange: (change: TodoChange) => Promise<void>
}

export function TodoRow({
  todo,
  today,
  isEarlier = false,
  tabStop,
  onChange,
}: Props) {
  const { t } = useTranslation()
  const { title, day, isDue, section, place } = todo
  // Ticked at once; the note is written and read again a moment later.
  const [done, showDone] = useOptimistic(place.isDone)
  const toggle = () =>
    startTransition(async () => {
      showDone(!done)
      await onChange({ type: done ? 'Untick' : 'Tick' })
    })
  const move = (day: string) => void onChange({ type: 'Move', day })
  const open = () => void openNoteTodo(todo)

  // On My Day already where it is not from an earlier day.
  const days = place.isDone
    ? []
    : [
        ...(isEarlier
          ? [{ label: t('tasks.today'), day: today, Icon: SunIcon }]
          : []),
        {
          label: t('tasks.tomorrow'),
          day: tomorrowOf(today),
          Icon: CalendarArrowUpIcon,
        },
      ]
  const makeTask = () => void onChange({ type: 'MakeTask' })

  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
    if (key === 'ArrowDown') moveFocus(e.currentTarget, 1)
    else if (key === 'ArrowUp') moveFocus(e.currentTarget, -1)
    else if (e.repeat && key !== ' ') return
    else if (key === 'Enter') open()
    else if (key === ' ') {
      if (!e.repeat) toggle()
    } else if (key === 't' && isEarlier) move(today)
    else return
    e.preventDefault()
  }

  const button = (label: string, act: () => void) => (
    <Button
      key={label}
      size="sm"
      variant="ghost"
      tabIndex={-1}
      className="h-7 px-2 text-xs font-normal"
      onClick={e => {
        e.stopPropagation()
        act()
      }}
    >
      {label}
    </Button>
  )
  const shown = isDue
    ? day && dateWith(t, 'due', day, today)
    : isEarlier && day && shortDate(day, today)

  return (
    <ContextMenu modal={false}>
      <ContextMenuTrigger asChild>
        <div
          role="button"
          tabIndex={tabStop ? 0 : -1}
          data-todo-row
          aria-keyshortcuts={isEarlier ? 'Enter Space T' : 'Enter Space'}
          onClick={open}
          onKeyDown={onKeyDown}
          className="task-row group relative flex items-center gap-3 rounded-md text-start"
        >
          <TaskCheck
            title={title}
            done={done}
            onChange={toggle}
            isSquare
            tabIndex={-1}
          />
          <div className="min-w-0 flex-1">
            <div
              data-tip-on-focus
              className={cn(
                'truncate text-base',
                done && 'text-muted-foreground line-through'
              )}
            >
              {title}
            </div>
            <div className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
              <FileTextIcon className="size-3 shrink-0" />
              <span className="truncate" {...tip(place.path)}>
                {inRow(noteName(place.path), section)}
              </span>
            </div>
          </div>
          {!place.isDone && (
            <span className="todo-acts">
              {days.map(({ label, day }) => button(label, () => move(day)))}
              {button(t('noteTodos.makeTask'), makeTask)}
            </span>
          )}
          {shown && day && (
            <span
              {...tip(fullDate(day))}
              className={cn(
                'min-w-22 shrink-0 text-end text-xs whitespace-nowrap text-muted-foreground',
                !done && isDue && isOverdue(day, today) && 'text-destructive'
              )}
            >
              {shown}
            </span>
          )}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onSelect={open}>
          <FileTextIcon />
          {t('noteTodos.openNote')}
        </ContextMenuItem>
        <ContextMenuSeparator />
        {days.map(({ label, day, Icon }) => (
          <ContextMenuItem key={label} onSelect={() => move(day)}>
            <Icon />
            {label}
          </ContextMenuItem>
        ))}
        {!place.isDone && (
          <ContextMenuItem onSelect={makeTask}>
            <CircleCheckIcon />
            {t('noteTodos.makeTask')}
          </ContextMenuItem>
        )}
        <ContextMenuItem onSelect={toggle}>
          {place.isDone ? <SquareIcon /> : <SquareCheckIcon />}
          {t(place.isDone ? 'noteTodos.untick' : 'noteTodos.tick')}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
