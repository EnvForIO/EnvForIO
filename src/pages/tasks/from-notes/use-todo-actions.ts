/**
 * What can be done with a to-do in My Day, and what is said of it. Where the
 * line says something else by now, nothing is changed and `onAsk` gets the
 * question.
 */
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { changeNoteTodo } from '@/api/note-todos'
import { noteKeys } from '@/api/notes'
import { taskKeys } from '@/api/tasks'
import { offerOf, useUndoAndTell } from '@/hooks/use-undo-toast'
import { noteName } from '@/lib/note-path'
import { notice } from '@/lib/notice'
import type { NoteTodo, TodoChange } from '@/lib/tauri-bindings'
import { dateInText } from '../dates'

/** A change that was not made, as the line is another one. */
export interface Asked {
  todo: NoteTodo
  change: TodoChange
  now: NoteTodo | null // null: it is gone
}

let shown: string | null = null

/** One message, about the last of several ticked one after the other. */
function inPlaceOfLast(change: number): string {
  if (shown !== null) toast.dismiss(shown)
  shown = offerOf(change)
  return shown
}

export function useTodoActions(
  today: string,
  onAsk: (asked: Asked | null) => void
) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const undo = useUndoAndTell()

  const said = (todo: NoteTodo, change: TodoChange) => {
    const { title } = todo
    const note = noteName(todo.place.path)
    switch (change.type) {
      case 'Tick':
        return { text: t('noteTodos.ticked', { title, note }) }
      case 'Untick':
        return null // it is back in the list
      case 'Move': {
        const day = dateInText(change.day, today)
        return { text: t('noteTodos.moved', { title, day, note }) }
      }
      case 'MakeTask':
        return {
          text: t('noteTodos.isTask', { title }),
          description: t('noteTodos.lineStays', { note }),
        }
    }
  }

  /** Resolves once the lists show it. */
  return async (todo: NoteTodo, change: TodoChange): Promise<void> => {
    onAsk(null)
    try {
      const outcome = await changeNoteTodo(todo, change)
      if (outcome.type === 'Reworded' || outcome.type === 'Gone') {
        const now = outcome.type === 'Reworded' ? outcome.now : null
        return onAsk({ todo, change, now })
      }
      if (outcome.type === 'Already')
        toast(
          t(
            change.type === 'Untick'
              ? 'noteTodos.alreadyOpen'
              : 'noteTodos.already'
          )
        )
      else {
        const message = said(todo, change)
        if (message)
          notice(message.text, {
            id: inPlaceOfLast(outcome.undo),
            description: message.description,
            action: {
              label: t('undo.undo'),
              onClick: () => undo(outcome.undo),
            },
          })
      }
      if (change.type === 'MakeTask')
        await client.invalidateQueries({ queryKey: taskKeys.all })
      await client.invalidateQueries({ queryKey: noteKeys.todos })
    } catch (error) {
      toast.error(errorText(error))
    }
  }
}
