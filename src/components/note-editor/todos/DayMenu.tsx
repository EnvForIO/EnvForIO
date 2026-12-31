/** Another day for a to-do, from the button at the end of its line. */
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { EditorSelection } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { nextWeekOf, shortDate, tomorrowOf } from '@/pages/tasks/dates'
import { host } from '../host'
import { sayChanged } from '../table/kept'
import { type DayMenuAt, onDayMenu } from './menu-host'
import { dayIn, todoIn } from './read'
import { setDay } from './write'

/** To type another day: the one that is there is picked, or there is room. */
function typeDay(view: EditorView, at: number): void {
  const line = view.state.doc.lineAt(at)
  const todo = todoIn(line.text)
  if (!todo) return
  const day = dayIn(todo.words)
  const start = line.from + todo.from
  if (day) {
    const selection = EditorSelection.single(start + day.from, start + day.to)
    view.dispatch({ selection, scrollIntoView: true })
    return
  }
  view.dispatch({
    changes: { from: line.from + todo.to, to: line.to, insert: ' ' },
    selection: { anchor: line.from + todo.to + 1 },
    scrollIntoView: true,
    userEvent: 'input.type',
  })
}

export function DayMenu({ view }: { view: EditorView }) {
  const { t } = useTranslation()
  const [at, setAt] = useState<DayMenuAt | null>(null)
  const [isOpen, setIsOpen] = useState(false)
  useEffect(
    () =>
      onDayMenu(view, at => {
        setAt(at)
        setIsOpen(true)
      }),
    [view]
  )
  const { today } = host(view.state)
  if (!at || !today) return null

  const onLine = (act: (from: number) => void) => () => {
    const line = at.line()
    if (!line) return sayChanged()
    act(line.from)
  }
  const move = (date: string | null) => onLine(from => setDay(view, from, date))
  const line = at.line()
  const words = line && todoIn(view.state.sliceDoc(line.from, line.to))?.words
  const { left, top, width, height } = at.box
  // Not inside the note: its box would be what "fixed" is measured from.
  return createPortal(
    <DropdownMenu modal={false} open={isOpen} onOpenChange={setIsOpen}>
      <DropdownMenuTrigger
        aria-hidden
        tabIndex={-1}
        className="pointer-events-none fixed opacity-0"
        style={{ left, top, width, height }}
      />
      <DropdownMenuContent
        align="start"
        onCloseAutoFocus={event => {
          event.preventDefault()
          view.focus()
        }}
      >
        <DropdownMenuItem onSelect={move(today)}>
          {t('tasks.today')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={move(tomorrowOf(today))}>
          {t('tasks.tomorrow')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={move(nextWeekOf(today))}>
          {t('noteTodos.nextMonday')}
          <DropdownMenuShortcut>
            {shortDate(nextWeekOf(today), today)}
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => {
            view.focus()
            onLine(from => typeDay(view, from))()
          }}
        >
          {t('noteTodos.anotherDay')}
          <DropdownMenuShortcut>
            {t('noteTodos.anotherDayHint')}
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        {words && dayIn(words) && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={move(null)}>
              {t('noteTodos.noDay')}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>,
    document.body
  )
}
