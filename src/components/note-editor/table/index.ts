/**
 * Tables edited in their cells. `show.ts` draws them, `guard.ts` keeps them
 * tables, `cursor.ts` and `keys.ts` go through them, `edit.ts` changes their
 * rows and columns, `clipboard.ts` copies and pastes cells and `tools.ts`
 * says where the buttons of `TableTools.tsx` stand.
 */
import type { Extension } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import {
  cellsSelected,
  cursorPlace,
  inCell,
  selectedCells,
  toCell,
  writeCell,
} from './cursor'
import { goBelow, lineBelow, writeBelow } from './below'
import { tableClipboard } from './clipboard'
import { keeper } from './kept'
import { structure, tableGuard } from './guard'
import { tableKeys } from './keys'
import { sideways, tableTools } from './tools'
import { longTables } from './widths'
import { padding } from './padding'
import { rowAt, tableAt, placeAt } from './tables'

/**
 * Before a key writes something. Several selected cells: the text goes into
 * the one the selection began in. A cell that is not in the text yet: it is
 * written. An input method takes over the text of the page right after this,
 * so it all has to be there.
 */
function makeRoom(view: EditorView): void {
  const { state } = view
  const block = selectedCells(state)
  if (block) {
    const { anchor } = state.selection.main
    const { cell } = placeAt(state, block.table, anchor)
    if (cell) view.dispatch({ selection: { anchor: cell.from, head: cell.to } })
    return
  }
  if (writeCell(view) || writeBelow(view)) return
  // Right below a table a text would be one more row.
  const { main } = state.selection
  const line = state.doc.lineAt(main.head)
  const above = line.length === 0 && line.from > 0 && line.from - 1
  if (main.empty && above !== false && tableAt(state, above))
    view.dispatch({
      changes: { from: line.from, insert: '\n' },
      selection: { anchor: line.from + 1 },
      annotations: structure.of(true),
      userEvent: 'input.type',
    })
}

const writes = (event: KeyboardEvent) =>
  event.keyCode === 229 || // an input method has it
  event.key === 'Dead' ||
  ([...event.key].length === 1 &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey) // for a menu; text with AltGr comes by `beforeinput`

/** A press under a table that ends the note is for the line below it. */
function pressBelow(event: MouseEvent, view: EditorView): boolean {
  const { state } = view
  const table = tableAt(state, state.doc.length)
  if (!table || (event.target as Element).closest('.note-cells-scroll'))
    return false
  const rows = view.contentDOM.querySelectorAll('.note-cells-row')
  const last = rows[rows.length - 1]?.getBoundingClientRect()
  if (!last || event.clientY <= last.bottom) return false
  event.preventDefault()
  goBelow(view, table)
  view.focus()
  return true
}

const typing = EditorView.domEventHandlers({
  keydown(event, view) {
    if (!view.compositionStarted && writes(event)) makeRoom(view)
    return false
  },
  // Text that comes without a key: dictation, or a panel of signs.
  beforeinput(event, view) {
    if (!view.compositionStarted && event.inputType === 'insertText')
      makeRoom(view)
    return false
  },
  mousedown(event, view) {
    const target = (event.target as Element).closest<HTMLElement>(
      '.note-cell-unwritten'
    )
    if (event.button !== 0) return false
    // On selected cells a press begins anew; it does not drag their text.
    if (!target && selectedCells(view.state) && !event.shiftKey) {
      const anchor = view.posAtCoords({ x: event.clientX, y: event.clientY })
      if (anchor !== null) view.dispatch({ selection: { anchor } })
    }
    if (!target) return pressBelow(event, view)
    const pos = view.posAtDOM(target)
    const table = tableAt(view.state, pos)
    if (!table) return false
    event.preventDefault()
    const { row } = placeAt(view.state, table, pos)
    const column = Number(target.dataset['column'])
    view.dispatch({
      ...toCell(view.state, table, { row, column }),
      userEvent: 'select.pointer',
    })
    view.focus()
    return true
  },
})

/**
 * A press right of a text leaves the cursor of the page behind the cell, which
 * is the same place in the text but is drawn in the next cell, and an input
 * method would write there.
 */
function drawInCell(view: EditorView, pos: number, side: 1 | -1): void {
  const selection = view.hasFocus && document.getSelection()
  if (!selection) return
  const { node, offset } = view.domAtPos(pos, side)
  if (node instanceof Text && selection.anchorNode !== node)
    selection.collapse(node, offset)
}

/** Undo or a change from outside can leave the cursor at a bar. */
const stayInCells = EditorView.updateListener.of(update => {
  const { view, state, docChanged, selectionSet, focusChanged } = update
  const { main } = state.selection
  // Another listener may have gone on already.
  if (view.state !== state || !main.empty || view.compositionStarted) return
  const at = cursorPlace(state)
  if (!at) return
  const { cell } = at
  if (cell && at.isInside && main.head >= cell.to)
    drawInCell(view, main.head, cell.from < cell.to ? -1 : 1)
  if (!docChanged && !selectionSet && !focusChanged) return
  // Behind the text only what is typed there leads.
  const isPointed = selectionSet && !docChanged && cell && main.head > cell.to
  if (at.isInside && !isPointed) return
  const { cells } = rowAt(state, at.table, at.row)
  if (cells.length === 0) return
  const offset = cell ? Math.max(0, main.head - cell.from) : 0
  view.dispatch(toCell(state, at.table, at, offset))
})

export const tableEditing: Extension = [
  keeper,
  lineBelow,
  inCell,
  cellsSelected,
  tableGuard,
  padding,
  typing,
  stayInCells,
  tableClipboard,
  tableTools,
  sideways,
  longTables,
  tableKeys,
]
