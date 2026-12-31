/** Under a to-do that another program has changed since it was read: what it
 *  says now, and whether to go on with that. Until then nothing is changed. */
import { useTranslation } from 'react-i18next'
import { openNoteTodo } from '@/api/note-todos'
import { Button } from '@/components/ui/button'
import { noteName } from '@/lib/note-path'
import type { NoteTodo } from '@/lib/tauri-bindings'
import type { Asked } from './use-todo-actions'

const GO_ON = {
  Tick: 'noteTodos.tickIt',
  Untick: 'noteTodos.untickIt',
  Move: 'noteTodos.moveIt',
  MakeTask: 'noteTodos.makeTask',
} as const

export function TodoQuestion({
  asked: { todo, change, now },
  onGoOn,
  onClose,
}: {
  asked: Asked
  onGoOn: (now: NoteTodo) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const button = (label: string, act: () => void) => (
    <Button
      size="sm"
      variant="ghost"
      className="h-7 px-3 text-xs"
      onClick={act}
    >
      {label}
    </Button>
  )
  // With its day: that can be what is new.
  const words = now && [now.title, now.day].filter(Boolean).join(' ')
  return (
    <div role="alert" className="ms-7 mb-2 text-xs">
      <p>
        {now
          ? t('noteTodos.reworded', { words })
          : t('noteTodos.gone', { note: noteName(todo.place.path) })}
      </p>
      <div className="-ms-3 flex flex-wrap">
        {now && button(t(GO_ON[change.type]), () => onGoOn(now))}
        {button(t('noteTodos.openNote'), () => void openNoteTodo(now ?? todo))}
        {button(t(now ? 'noteTodos.leaveIt' : 'noteTodos.takeOff'), onClose)}
      </div>
    </div>
  )
}
