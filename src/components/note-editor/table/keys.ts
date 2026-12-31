/**
 * The keys in a drawn table: from cell to cell, out of the table, and rows
 * and columns moved.
 */
import { isolateHistory } from '@codemirror/commands'
import { type EditorState, EditorSelection } from '@codemirror/state'
import { type EditorView, type KeyBinding, keymap } from '@codemirror/view'
import { goBelow, tableAbove, writeBelow } from './below'
import { cursorPlace, goTo, selectedCells, writeCell } from './cursor'
import {
  addRow,
  type Change,
  clear,
  deleteRow,
  moveColumn,
  moveRow,
} from './edit'
import { structure } from './guard'
import {
  type Place,
  rowAt,
  rowsOf,
  showSource,
  type Table,
  tableAt,
  tablesOf,
} from './tables'

/** Makes changes to a table, then puts the cursor in the cell at `place`. */
export function change(
  view: EditorView,
  table: Table,
  changes: Change | Change[],
  place: Place,
  offset?: number,
  userEvent = 'input'
): boolean {
  view.dispatch({
    changes,
    annotations: [structure.of(true), isolateHistory.of('full')],
    userEvent,
  })
  // Also one still shown as Markdown, when its |---| line had the cursor.
  const now = tablesOf(view.state).find(
    t => t.from <= table.from && t.to >= table.from
  )
  if (now) goTo(view, now, place, offset)
  return true
}

/** To the line below the table; at the end of the note there is none yet, and
 *  going there writes none. */
export function leave(view: EditorView, table: Table): boolean {
  if (table.to === view.state.doc.length) return goBelow(view, table)
  view.dispatch({
    selection: EditorSelection.cursor(table.to + 1),
    scrollIntoView: true,
    userEvent: 'select',
  })
  return true
}

// ---------------------------------------------------------------------------
// Tab and Enter

function tab(view: EditorView, back: boolean): boolean {
  const at = cursorPlace(view.state)
  if (!at) return false
  const { table, row, column } = at
  const columns = Math.max(1, table.align.length)
  if (back) {
    if (column > 0) return goTo(view, table, { row, column: column - 1 })
    if (row === 0) return true
    return goTo(view, table, { row: row - 1, column: columns - 1 })
  }
  if (column < columns - 1)
    return goTo(view, table, { row, column: column + 1 })
  const next = { row: row + 1, column: 0 }
  if (next.row < rowsOf(table)) return goTo(view, table, next)
  return change(view, table, addRow(view.state, table, next.row), next)
}

/** Down in the column; an empty last row ends the table, as in a list. */
function enter(view: EditorView): boolean {
  const { state } = view
  if (firstRow(view)) return true
  const at = cursorPlace(state)
  if (!at) return false
  const { table, row, column } = at
  const next = { row: row + 1, column }
  if (next.row < rowsOf(table)) return goTo(view, table, next)
  const isEmpty = rowAt(state, table, row).cells.every(c => c.from === c.to)
  if (row === 0 || !isEmpty)
    return change(view, table, addRow(state, table, next.row), next)
  view.dispatch({
    changes: deleteRow(state, table, row),
    annotations: structure.of(true),
    userEvent: 'delete',
  })
  const now = tableAt(view.state, table.from)
  return now ? leave(view, now) : true
}

/** Enter behind a |---| line that was just typed: the first row. */
function firstRow(view: EditorView): boolean {
  const { state } = view
  const { head, empty } = state.selection.main
  const line = state.doc.lineAt(head)
  const table = tablesOf(state).find(t => t.first + 1 === line.number)
  if (!table || !empty || head !== line.to || table.last !== line.number)
    return false
  return change(view, table, addRow(state, table, 1), { row: 1, column: 0 })
}

// ---------------------------------------------------------------------------
// Arrows

function sideways(view: EditorView, forward: boolean): boolean {
  const { main } = view.state.selection
  const at = main.empty ? cursorPlace(view.state) : null
  if (!at) return false
  const { table, row, column, cell } = at
  const isWritten = cell !== null && cell.end > cell.start
  if (isWritten && (forward ? main.head < cell.to : main.head > cell.from))
    return false
  const last = table.columns - 1
  if (forward ? column < last : column > 0) {
    const next = { row, column: column + (forward ? 1 : -1) }
    return goTo(view, table, next, forward ? 0 : undefined)
  }
  if (forward)
    return row < rowsOf(table) - 1
      ? goTo(view, table, { row: row + 1, column: 0 }, 0)
      : leave(view, table)
  if (row > 0) return goTo(view, table, { row: row - 1, column: last })
  if (table.from > 0)
    view.dispatch({
      selection: { anchor: table.from - 1 },
      scrollIntoView: true,
      userEvent: 'select',
    })
  return true
}

function upOrDown(view: EditorView, forward: boolean): boolean {
  const { state } = view
  const { main } = state.selection
  const at = main.empty ? cursorPlace(state) : null
  if (!at) return false
  const { table, row, column, cell } = at
  // Within a cell of several lines.
  const isEnd = cell !== null && main.head >= cell.to && main.head > cell.from
  const side = isEnd ? -1 : 1
  const start = EditorSelection.cursor(main.head, side)
  const { head } = view.moveVertically(start, forward)
  if (cell && head !== main.head && head >= cell.from && head <= cell.to)
    if (cell.from < cell.to && isOtherLine(view, main.head, head)) return false
  const next = { row: row + (forward ? 1 : -1), column }
  if (next.row >= rowsOf(table)) return leave(view, table)
  if (next.row < 0) return table.from === 0 // else as in any text
  const target = rowAt(state, table, next.row).cells[column]
  const x = view.coordsAtPos(main.head, side)?.left
  const edge =
    target &&
    view.coordsAtPos(forward ? target.from : target.to, forward ? 1 : -1)
  if (!target || x === undefined || !edge) return goTo(view, table, next)
  const y = (edge.top + edge.bottom) / 2
  const pos = view.posAtCoords({ x, y }, false)
  return goTo(view, table, next, Math.max(0, pos - target.from))
}

function isOtherLine(view: EditorView, a: number, b: number): boolean {
  const [one, other] = [view.coordsAtPos(a, 1), view.coordsAtPos(b, 1)]
  return !!one && !!other && Math.abs(one.top - other.top) > 4 // px
}

/** Home and End stay in the cell. */
const toEdge =
  (end: boolean, extend: boolean) =>
  (view: EditorView): boolean => {
    const at = cursorPlace(view.state)
    if (!at) return false
    const { cell } = at
    if (!cell) return true // not in the text yet: it has one place only
    const head = end ? cell.to : cell.from
    const { anchor } = view.state.selection.main
    view.dispatch({
      selection: extend
        ? EditorSelection.range(anchor, head)
        : EditorSelection.cursor(head, end ? -1 : 1),
      scrollIntoView: true,
      userEvent: 'select',
    })
    return true
  }

// ---------------------------------------------------------------------------
// Rows and columns, deleting

const moving =
  (rows: number, columns: number) =>
  (view: EditorView): boolean => {
    const { state } = view
    const at = cursorPlace(state)
    if (!at) return false
    const { table, row, column, cell } = at
    const to = { row: row + rows, column: column + columns }
    const changes = rows
      ? moveRow(state, table, row, to.row)
      : moveColumn(state, table, column, to.column)
    if (changes.length === 0) return true
    const offset = state.selection.main.head - (cell?.from ?? 0)
    return change(view, table, changes, to, cell ? offset : undefined, 'move')
  }

export function clearSelected(view: EditorView): boolean {
  const block = selectedCells(view.state)
  if (!block) return false
  const { table, top: row, left: column } = block
  const changes = clear(view.state, table, block)
  return change(view, table, changes, { row, column }, 0, 'delete')
}

/** At its edge a cell has nothing more to delete. */
const erase =
  (forward: boolean) =>
  (view: EditorView): boolean => {
    const { state } = view
    if (clearSelected(view)) return true
    const { main } = state.selection
    if (!main.empty) return false
    const at = cursorPlace(state)
    if (at)
      return (
        !at.cell ||
        (forward ? main.head >= at.cell.to : main.head <= at.cell.from)
      )
    // Text right below a table would become a row: into the table instead.
    const line = state.doc.lineAt(main.head)
    if (forward || main.head !== line.from) return false
    const above = tablesOf(state).find(
      t =>
        !t.source &&
        (t.last === line.number - 1 ||
          (t.last === line.number - 2 &&
            line.length > 0 &&
            state.doc.line(line.number - 1).text.trim() === ''))
    )
    if (!above) return false
    const last = { row: rowsOf(above) - 1, column: above.align.length - 1 }
    return goTo(view, above, last)
  }

function breakLine(view: EditorView): boolean {
  if (selectedCells(view.state)) return true // it would only empty them
  if (!cursorPlace(view.state)) return false
  writeCell(view)
  view.dispatch(view.state.replaceSelection('<br>'), {
    scrollIntoView: true,
    userEvent: 'input.type',
  })
  return true
}

/** Back from the Markdown, or out of the table. */
function escape(view: EditorView): boolean {
  const { state } = view
  const at = cursorPlace(state)
  if (at) return leave(view, at.table)
  const { head } = state.selection.main
  const open = tablesOf(state).find(
    t => t.source && t.from <= head && t.to >= head
  )
  return open ? closeSource(view, open) : false
}

export function closeSource(view: EditorView, table: Table): boolean {
  view.dispatch({ effects: showSource.of({ pos: table.from, on: false }) })
  const now = tableAt(view.state, table.from)
  if (now) goTo(view, now, { row: 0, column: 0 })
  view.focus()
  return true
}

const inTable = (state: EditorState) => cursorPlace(state) !== null

/** In the line below the table that is not in the text yet. */
const below =
  (run: (view: EditorView, table: Table) => boolean) =>
  (view: EditorView): boolean => {
    const table = tableAbove(view.state)
    return table !== null && run(view, table)
  }
const back = below((view, table) =>
  goTo(view, table, { row: rowsOf(table) - 1, column: 0 })
)
const stay = below(() => true)

const belowKeys: KeyBinding[] = [
  { key: 'ArrowUp', run: back },
  { key: 'ArrowLeft', run: back },
  { key: 'Backspace', run: back },
  { key: 'Tab', run: stay, shift: back },
  { key: 'ArrowDown', run: stay },
  { key: 'ArrowRight', run: stay },
  { key: 'Home', run: stay },
  { key: 'End', run: stay },
  { key: 'Delete', run: stay },
  { key: 'Enter', run: writeBelow, shift: writeBelow },
]

const keys: KeyBinding[] = [
  ...belowKeys,
  { key: 'Tab', run: v => tab(v, false), shift: v => tab(v, true) },
  { key: 'Enter', run: enter, shift: breakLine },
  { key: 'ArrowRight', run: v => sideways(v, true) },
  { key: 'ArrowLeft', run: v => sideways(v, false) },
  { key: 'ArrowDown', run: v => upOrDown(v, true) },
  { key: 'ArrowUp', run: v => upOrDown(v, false) },
  { key: 'Home', run: toEdge(false, false), shift: toEdge(false, true) },
  { key: 'End', run: toEdge(true, false), shift: toEdge(true, true) },
  { key: 'Alt-ArrowUp', run: moving(-1, 0) },
  { key: 'Alt-ArrowDown', run: moving(1, 0) },
  { key: 'Alt-Shift-ArrowLeft', run: moving(0, -1) },
  { key: 'Alt-Shift-ArrowRight', run: moving(0, 1) },
  // Copies the line elsewhere, which a row would take for text.
  { key: 'Alt-Shift-ArrowUp', run: v => inTable(v.state) },
  { key: 'Alt-Shift-ArrowDown', run: v => inTable(v.state) },
  { key: 'Backspace', run: erase(false) },
  { key: 'Delete', run: erase(true) },
  { key: 'Escape', run: escape },
]

export const tableKeys = keymap.of(keys)
