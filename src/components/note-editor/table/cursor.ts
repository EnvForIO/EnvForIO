/**
 * The cursor in a drawn table: which cell it is in, going from cell to cell,
 * and several cells selected at once.
 *
 * A cell that is not in the text ("||", or a row with fewer cells than the
 * head) can have the cursor, too, but is only written when something is typed
 * into it. Until then `unwritten` says in which column the cursor is.
 */
import { EditorSelection, type EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { wholeCells } from '../preview/active'
import { setUnwritten, unwritten } from './below'
import { structure } from './guard'
import { longerRuler } from './edit'
import {
  type Place,
  type PlaceInText,
  placeAt,
  rowAt,
  type Table,
  tableAt,
  tableField,
} from './tables'

export interface CursorPlace extends PlaceInText {
  table: Table
}

/** The cell with the cursor; null outside of tables. */
export function cursorPlace(state: EditorState): CursorPlace | null {
  const { head } = state.selection.main
  const table = tableAt(state, head)
  if (!table) return null
  const place = placeAt(state, table, head)
  const column = state.field(unwritten, false)
  if (column === 'below') return null
  if (column == null) return { table, ...place }
  const cell = rowAt(state, table, place.row).cells[column] ?? null
  return { table, row: place.row, column, cell, isInside: true }
}

/** Cells of one table, both ends included. */
export interface Block {
  table: Table
  top: number
  bottom: number
  left: number
  right: number
}

/** What is selected if it is more than one cell of one table, else null. */
export function selectedCells(state: EditorState): Block | null {
  const { anchor, head, empty } = state.selection.main
  const table = empty ? null : tableAt(state, anchor)
  if (!table || head < table.from || head > table.to) return null
  const a = placeAt(state, table, anchor)
  const b = placeAt(state, table, head)
  if (a.row === b.row && a.column === b.column) return null
  return {
    table,
    top: Math.min(a.row, b.row),
    bottom: Math.max(a.row, b.row),
    left: Math.min(a.column, b.column),
    right: Math.max(a.column, b.column),
  }
}

export const cellsSelected = wholeCells.compute(
  ['selection', tableField],
  state => selectedCells(state) !== null
)

/** Says in the page that the browser draws the cursor and the selection. */
export const inCell = EditorView.editorAttributes.compute(
  ['selection', unwritten, tableField],
  (state): Record<string, string> => {
    const at = cursorPlace(state)
    const isInOne =
      at !== null && placeAt(state, at.table, state.selection.main.anchor)
    const isWhole = selectedCells(state) !== null
    const isSame =
      isInOne &&
      tableAt(state, state.selection.main.anchor) === at.table &&
      isInOne.row === at.row
    return isWhole || isSame ? { class: 'note-in-cell' } : {}
  }
)

// ---------------------------------------------------------------------------

/** What puts the cursor in a cell, `offset` from its start or at its end. */
export function toCell(
  state: EditorState,
  table: Table,
  { row, column }: Place,
  offset = Infinity
) {
  const { cells, line } = rowAt(state, table, row)
  const cell = cells[column]
  const at = cell ? Math.min(cell.to, cell.from + offset) : line.to
  // The side tells which of two texts the cursor belongs to at a bar.
  const side = cell && at === cell.to && cell.to > cell.from ? -1 : 1
  const isWritten = cell && cell.end > cell.start
  return {
    selection: EditorSelection.cursor(at, side),
    effects: isWritten ? [] : [setUnwritten.of(column)],
  }
}

export function goTo(
  view: EditorView,
  table: Table,
  place: Place,
  offset?: number
): boolean {
  view.dispatch({
    ...toCell(view.state, table, place, offset),
    scrollIntoView: true,
    userEvent: 'select',
  })
  return true
}

/** Writes the cell with the cursor if it is not in the text yet. */
export function writeCell(view: EditorView): boolean {
  const { state } = view
  const place = cursorPlace(state)
  if (!place || !state.selection.main.empty) return false
  const { table, row, column, cell } = place
  if (cell && cell.end > cell.start) return true
  const { line, cells, closes, opens, end } = rowAt(state, table, row)
  let from = cell?.start ?? line.from + end
  let insert = '  '
  let into = 1
  if (!cell) {
    const missing = column - cells.length
    const bar = closes || (opens && cells.length === 0) ? '' : ' |'
    insert = bar + '  |'.repeat(missing + 1)
    into = bar.length + missing * 3 + 1
  } else from = cell.start
  // The |---| line has to have the column of a new head, too.
  const ruler = row === 0 && !cell ? longerRuler(state, table, column + 1) : []
  view.dispatch({
    changes: [{ from, insert }, ...ruler],
    selection: EditorSelection.cursor(from + into, 1),
    annotations: structure.of(true),
    userEvent: 'input.type',
  })
  return true
}
