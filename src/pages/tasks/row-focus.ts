/**
 * Moving the keyboard between task rows and the details pane. Rows and the
 * pane are found by their data attributes, as they are far apart in the tree
 * and the rows of one page belong to several lists.
 */

const ROW = '[data-task-row]'
const ANY_ROW = `${ROW}, [data-todo-row]` // those of the notes, too

export const rowOf = (id: number) =>
  document.querySelector<HTMLElement>(`[data-task-row="${id}"]`)

/** The ids of the rows on the page, from top to bottom. */
export const shownIds = (): string[] =>
  [...document.querySelectorAll<HTMLElement>(ROW)].map(
    row => row.dataset['taskRow'] ?? ''
  )

/** On to the row below (1) or above (-1), also into the page's next list. */
export function moveFocus(from: HTMLElement, step: 1 | -1): void {
  const rows = [...document.querySelectorAll<HTMLElement>(ANY_ROW)]
  rows[rows.indexOf(from) + step]?.focus()
}

/** Into the details pane, once it is there. */
export function focusDetails(): void {
  requestAnimationFrame(() =>
    document.querySelector<HTMLElement>('[data-task-details]')?.focus()
  )
}

/** The row that takes over when this one goes: the next, or the one before. */
export function rowAfter(id: number): HTMLElement | null {
  const row = rowOf(id)
  if (!row) return null
  const rows = [...document.querySelectorAll<HTMLElement>(ROW)]
  const at = rows.indexOf(row)
  // Its subtasks, in the same block below it, go with it.
  const block = rows.filter(r => row.parentElement?.contains(r)).length
  return rows[at + block] ?? rows[at - 1] ?? null
}
