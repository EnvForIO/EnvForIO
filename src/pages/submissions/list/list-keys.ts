/**
 * Moving the keyboard through the list: the lines in "Needs you", the heads
 * of the groups and the rows are one Tab stop, found by their attribute, as
 * they are far apart in the tree.
 */
const STOP = '[data-list-stop]'

const stops = () => [...document.querySelectorAll<HTMLElement>(STOP)]

export const stopKey = (el: HTMLElement): string => el.dataset['listStop'] ?? ''

export function focusStop(key: string): void {
  const line = stops().find(el => stopKey(el) === key)
  line?.focus()
  // A message that is left gives the focus back to what had it before, once.
  if (document.activeElement !== line) line?.focus()
}

/** A paper's line: this one if it is there still, else its first. */
export function focusPaper(id: number, key: string | null): void {
  const own = stops().filter(el => stopKey(el).endsWith(` ${id}`))
  const line = own.find(el => stopKey(el) === key) ?? own[0]
  line?.focus({ preventScroll: true })
  void line?.scrollIntoView?.({ block: 'nearest' })
}

/** The first paper of the list itself. */
export function focusFirstRow(): void {
  const row = stops().find(el => stopKey(el).startsWith('row '))
  if (row) focusStop(stopKey(row))
}

/** On to the line below (1) or above (-1). */
export function moveStop(from: HTMLElement, step: 1 | -1): void {
  const all = stops()
  all[all.indexOf(from) + step]?.focus()
}

/** The keys of the lines to try when this paper has gone: those after it,
 *  then those before. */
export function stopsAround(from: string, id: number): string[] {
  const keys = stops().map(stopKey)
  const at = keys.indexOf(from)
  return [
    ...keys.slice(at + 1),
    ...keys.slice(0, Math.max(at, 0)).reverse(),
  ].filter(key => !key.endsWith(` ${id}`))
}
