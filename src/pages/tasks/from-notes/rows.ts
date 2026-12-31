/** Which rows the lists show while one of them has a question under it. */
import type { NoteTodo } from '@/lib/tauri-bindings'
import type { Asked } from './use-todo-actions'

const isSame = (a: NoteTodo, b: NoteTodo) =>
  a.place.path === b.place.path &&
  a.place.words === b.place.words &&
  a.place.isDone === b.place.isDone

/** The same row as long as it says the same, wherever it is in the note. */
export function withKeys(todos: readonly NoteTodo[]) {
  const count = new Map<string, number>()
  return todos.map(todo => {
    const { path, words } = todo.place
    const name = JSON.stringify([path, words])
    const nth = count.get(name) ?? 0
    count.set(name, nth + 1)
    return { todo, key: `${name}${nth}` }
  })
}

/** The list was read again and has the new words, or no line at all: the row
 *  that was clicked stays in its place until the question is answered. */
export function withAsked(
  todos: readonly NoteTodo[],
  asked: (Asked & { at: number }) | null
): NoteTodo[] {
  if (!asked || todos.some(todo => isSame(todo, asked.todo))) return [...todos]
  const { todo, now, at } = asked
  const rest = todos.filter(other => !now || !isSame(other, now))
  return [...rest.slice(0, at), todo, ...rest.slice(at)]
}

export const isAsked = (todo: NoteTodo, asked: Asked | null) =>
  asked !== null && isSame(todo, asked.todo)
