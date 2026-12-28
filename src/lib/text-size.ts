/**
 * The text size of Preferences. It sets the root's font size (see
 * `theme-variables.css`), in every window. A copy in localStorage is there
 * before the first paint, and tells the other windows of a change.
 */
import type { TextSize } from '@/lib/tauri-bindings'

const KEY = 'text-size'

/** The same shares as in `theme-variables.css`. */
const SCALE: Record<TextSize, number> = {
  small: 0.9375,
  default: 1,
  large: 1.125,
}

const listeners = new Set<() => void>()

const isSize = (text: string | null): text is TextSize =>
  text !== null && text in SCALE

function current(): TextSize {
  const size = document.documentElement.dataset.text ?? null
  return isSize(size) ? size : 'default'
}

function show(size: TextSize): void {
  if (size === current()) return
  document.documentElement.dataset.text = size
  listeners.forEach(listener => listener())
}

/** Shows the size of last time, and follows the other windows from then on. */
export function startTextSize(): void {
  const showSaved = () => {
    try {
      const saved = localStorage.getItem(KEY)
      if (isSize(saved)) show(saved)
    } catch {
      // Without storage the size comes with the preferences, a moment later.
    }
  }
  showSaved()
  window.addEventListener('storage', event => {
    if (event.key === KEY) showSaved()
  })
}

/** Called with the preferences whenever they are read or saved. */
export function rememberTextSize(size: TextSize): void {
  show(size)
  try {
    localStorage.setItem(KEY, size)
  } catch {
    // See above.
  }
}

/** For what is measured in code: px at a root of 16px, at the size chosen. */
export const scaled = (px: number): number => Math.round(px * SCALE[current()])

/** Calls `listener` on every change; returns how to stop. */
export function onTextSize(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
