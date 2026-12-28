/**
 * Whether the focus just moved because the user pressed Tab or an arrow. A
 * closing menu or dialog gives the focus back too, and then the browser
 * reports it as `:focus-visible` all the same.
 */
const MOVES = ['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']
const JUMPS = ['Home', 'End']

let last = ''

export const isMovedByKey = () => [...MOVES, ...JUMPS].includes(last)

/** Call once per window. */
export function watchKeys(signal: AbortSignal): void {
  const early = { signal, capture: true, passive: true }
  const forget = () => {
    last = ''
  }
  const onKey = (e: KeyboardEvent) => {
    last = e.altKey || e.ctrlKey || e.metaKey ? '' : e.key
  }
  window.addEventListener('keydown', onKey, early)
  window.addEventListener('pointerdown', forget, early)
  // The window's own only, not that of a field in it.
  window.addEventListener('blur', forget, { signal })
}
