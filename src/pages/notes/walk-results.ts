/** The list below the search field, and going through it by key. */
export const RESULTS_ID = 'note-search-results'

/** Up and Down walk the results. */
export function walkResults(e: React.KeyboardEvent<HTMLElement>): void {
  const target = e.target as HTMLElement
  const next =
    e.key === 'ArrowDown'
      ? target.nextElementSibling
      : e.key === 'ArrowUp'
        ? target.previousElementSibling
        : null
  if (!(next instanceof HTMLElement)) return
  e.preventDefault()
  next.focus()
}
