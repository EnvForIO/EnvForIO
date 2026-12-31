/** Into the rows and out of them by keyboard, and `---` in the first line. */
import { EditorView, keymap } from '@codemirror/view'
import { host } from '../host'
import { setAdding, shownOf, textStart, boxOf } from './state'

/** What takes the cursor in the rows, from top to bottom. */
export const stops = (view: EditorView): HTMLElement[] => [
  ...boxOf(view).querySelectorAll<HTMLElement>('[data-stop]'),
]

/** The next place for the cursor above or below; below the last, the text. */
export function step(view: EditorView, from: Element | null, by: 1 | -1) {
  const all = stops(view)
  const at = all.findIndex(stop => stop === from)
  const next = all[at + by]
  if (next) next.focus()
  else if (by === 1) return false
  return true
}

/** Up from the first line of the text. */
function intoRows(view: EditorView): boolean {
  const { main } = view.state.selection
  if (!shownOf(view.state).top || !main.empty) return false
  const start = textStart(view.state)
  if (view.state.doc.lineAt(main.head).from !== start) return false
  const above = view.moveVertically(main, false).head
  if (above >= start && above !== main.head) return false
  const last = stops(view).at(-1)
  last?.focus()
  return last !== undefined
}

/** Three dashes at the top of a note begin its properties, as in Obsidian.
 *  They are typed all the same: whoever wants a rule goes on writing. */
const dashes = EditorView.inputHandler.of((view, from, to, text) => {
  const { state } = view
  if (text !== '-' || from !== 2 || to !== 2) return false
  if (state.doc.line(1).text !== '--' || !host(state).properties) return false
  view.dispatch({
    changes: { from, insert: '-' },
    selection: { anchor: 3 },
    effects: setAdding.of('dashes'),
    userEvent: 'input.type',
  })
  return true
})

export const propertyKeys = [
  dashes,
  keymap.of([{ key: 'ArrowUp', run: intoRows }]),
]
