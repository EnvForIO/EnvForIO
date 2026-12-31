/**
 * Asks for the menu with other days of a to-do. The button that opens it is
 * drawn by CodeMirror and the menu by React (`DayMenu.tsx`), so they meet
 * here. The line is kept: another program may move it while the menu is open.
 */
import type { Line } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { keep } from '../table/kept'

export interface DayMenuAt {
  /** Where the line is by now; null when it says something else. */
  line: () => { from: number; to: number } | null
  box: DOMRect // of the button
}

const listeners = new WeakMap<EditorView, (at: DayMenuAt) => void>()

export function onDayMenu(
  view: EditorView,
  open: (at: DayMenuAt) => void
): () => void {
  listeners.set(view, open)
  return () => listeners.delete(view)
}

export function openDayMenu(
  view: EditorView,
  line: Line,
  button: HTMLElement
): void {
  listeners.get(view)?.({
    line: keep(view, line.from, line.to),
    box: button.getBoundingClientRect(),
  })
}
