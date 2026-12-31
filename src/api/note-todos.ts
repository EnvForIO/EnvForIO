/**
 * The to-dos of the notes in My Day. Each is a line of a file that another
 * program may have changed, so a change can come back with a question
 * (`TodoOutcome`). Rust says `notes-changed` after each, which reads the list
 * again.
 */
import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import i18n from '@/i18n/config'
import {
  commands,
  unwrapResult,
  type NoteTodo,
  type TodoChange,
} from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import { errorText } from './error-text'
import { afterTyping, noteKeys, watchNotes } from './notes'

/** Those whose day has come. While they show, changes made in other programs
 *  are looked for as often as on the Notes page. */
export function useNoteTodos(enabled: boolean) {
  useEffect(() => (enabled ? watchNotes() : undefined), [enabled])
  return useQuery({
    queryKey: noteKeys.todos,
    queryFn: async () => unwrapResult(await commands.listNoteTodos()),
    enabled,
  }).data
}

/** What was typed goes first: it may be in the same note. */
export const changeNoteTodo = async (todo: NoteTodo, change: TodoChange) =>
  unwrapResult(
    await afterTyping(() => commands.changeNoteTodo(todo.place, change))
  )

/** Opens the note with the cursor at the end of the line. */
export async function openNoteTodo(todo: NoteTodo): Promise<void> {
  const { openNote } = useUIStore.getState()
  try {
    const { path, mark } = unwrapResult(await commands.findNoteTodo(todo.place))
    openNote(path, mark === null ? undefined : { after: mark })
    if (mark === null) toast(i18n.t('noteTodos.lineGone'))
  } catch (error) {
    toast.error(errorText(error))
  }
}
