/**
 * Rows and columns put in, moved and taken away, as changes of the text. Only
 * the lines that have to change do, and of those only the part that differs:
 * a table lined up by hand in another editor keeps its look, and so does one
 * that is not.
 *
 * Every function gives the changes, and leaves the cursor to the caller.
 */
import type { EditorState } from '@codemirror/state'
import { type Align, dashes, OTHER_BLOCK, rowOf, widthOf } from './rows'
import { lineOfRow, rowsOf, startOfRow, type Table } from './tables'

export interface Change {
  from: number
  to?: number
  insert?: string
}

// ---------------------------------------------------------------------------
// A line as its cells

type Kind = 'ruler' | 'row'

interface Parts {
  /** The marks of a list or quote. */
  prefix: string
  /** Each from bar to bar, with its spaces. */
  cells: string[]
  opens: boolean
  closes: boolean
}

function partsOf(table: Table, line: number, text: string): Parts {
  const row = rowOf(text, startOfRow(table, line, text))
  return {
    prefix: text.slice(0, row.start),
    cells: row.cells.map(({ start, end }) => text.slice(start, end)),
    opens: row.opens,
    closes: row.closes,
  }
}

function joined(
  { prefix, cells, opens, closes }: Parts,
  kind: Kind = 'row'
): string {
  // An empty cell at the edge, or one alone, is only a cell with its bars.
  const alone = cells.length === 1
  const first = cells[0] ?? ''
  // "# x|1" would be a heading, and "- |---" a list.
  const isOther =
    kind === 'row' ? OTHER_BLOCK.test(first) : /^\s*-\s/.test(first)
  const left = opens || alone || first.trim() === '' || isOther
  const right = closes || alone || cells.at(-1)?.trim() === ''
  return `${prefix}${left ? '|' : ''}${cells.join('|')}${right ? '|' : ''}`
}

const rulerOf = (state: EditorState, table: Table): Parts => {
  const line = table.first + 1
  return partsOf(table, line, state.doc.line(line).text)
}

/** Whether every bar of the row stands in line with one of the |---| line. */
function isAligned(ruler: Parts, row: Parts): boolean {
  if (row.opens !== ruler.opens || row.cells.length !== ruler.cells.length)
    return false
  const last = row.closes ? row.cells.length : row.cells.length - 1
  return row.cells
    .slice(0, last)
    .every((cell, i) => widthOf(cell) === widthOf(ruler.cells[i] ?? ''))
}

/** An empty cell for a new column or row, as wide as the others there. */
const blank = (ruler: Parts, row: Parts, column: number) =>
  isAligned(ruler, row)
    ? ' '.repeat(Math.max(2, ruler.cells[column]?.length ?? 2))
    : '  '

/** `value` in place of what the cell said, as wide as before if it fits. */
function filled(cell: string, value: string, align: Align, keep: boolean) {
  const room = keep ? widthOf(cell) - widthOf(value) - 2 : 0
  const space = ' '.repeat(Math.max(0, room))
  return align === 'end' ? ` ${space}${value} ` : ` ${value}${space} `
}

function difference(from: number, old: string, now: string): Change[] {
  if (old === now) return []
  let start = 0
  while (start < old.length && old[start] === now[start]) start++
  let end = 0
  const most = Math.min(old.length, now.length) - start
  while (end < most && old[old.length - 1 - end] === now[now.length - 1 - end])
    end++
  return [
    {
      from: from + start,
      to: from + old.length - end,
      insert: now.slice(start, now.length - end),
    },
  ]
}

/** Changes the cells of every line, the |---| line included. */
function eachLine(
  state: EditorState,
  table: Table,
  change: (cells: string[], kind: Kind, parts: Parts, row: number) => string[]
): Change[] {
  const changes: Change[] = []
  for (let n = table.first; n <= table.last; n++) {
    const { from, text } = state.doc.line(n)
    const parts = partsOf(table, n, text)
    const kind = n === table.first + 1 ? 'ruler' : 'row'
    const row = Math.max(0, n - table.first - 1)
    const cells = change([...parts.cells], kind, parts, row)
    if (
      cells.length === parts.cells.length &&
      cells.every((c, i) => c === parts.cells[i])
    )
      continue
    changes.push(...difference(from, text, joined({ ...parts, cells }, kind)))
  }
  return changes
}

// ---------------------------------------------------------------------------
// Rows

/** An empty row in front of `row`, which may be one past the last. */
export function addRow(state: EditorState, table: Table, row: number): Change {
  const ruler = rulerOf(state, table)
  const above = lineOfRow(table, Math.max(0, row - 1))
  const next = partsOf(table, above, state.doc.line(above).text)
  const cells = ruler.cells.map((_, i) => blank(ruler, next, i))
  const text = joined({ ...ruler, cells, opens: true, closes: true })
  // The first row stands behind the |---| line.
  const after = Math.max(above, table.first + 1)
  return { from: state.doc.line(after).to, insert: `\n${text}` }
}

export function deleteRow(
  state: EditorState,
  table: Table,
  row: number
): Change {
  const { from, to } = state.doc.line(lineOfRow(table, row))
  return { from: from - 1, to }
}

export const canMoveRow = (table: Table, row: number, to: number) =>
  row > 0 && to > 0 && to < rowsOf(table) && row !== to

export function moveRow(
  state: EditorState,
  table: Table,
  row: number,
  to: number
): Change[] {
  if (!canMoveRow(table, row, to)) return []
  const line = state.doc.line(lineOfRow(table, row))
  const other = state.doc.line(lineOfRow(table, to))
  return to > row
    ? [
        { from: line.from, to: line.to + 1 },
        { from: other.to, insert: `\n${line.text}` },
      ]
    : [
        { from: other.from, insert: `${line.text}\n` },
        { from: line.from - 1, to: line.to },
      ]
}

// ---------------------------------------------------------------------------
// Columns

export function addColumn(
  state: EditorState,
  table: Table,
  column: number,
  align: Align = 'none'
): Change[] {
  const old = rulerOf(state, table)
  const spaced = old.cells.some(cell => cell !== cell.trim())
  const dash = spaced ? ` ${dashes(align, 3)} ` : dashes(align, 3)
  return eachLine(state, table, (cells, kind, parts, row) => {
    // Beside a column without a head, that one gets its head as well.
    if (kind === 'ruler') while (cells.length < column) cells.push(dash)
    else if (row === 0) while (cells.length < column) cells.push('  ')
    // A row that is too short stays so: there it is empty all the same.
    if (column > cells.length) return cells
    const width = isAligned(old, parts) ? dash.length : 2
    cells.splice(column, 0, kind === 'ruler' ? dash : ' '.repeat(width))
    return cells
  })
}

/** The |---| line with at least so many columns. */
export function longerRuler(
  state: EditorState,
  table: Table,
  columns: number
): Change[] {
  const old = rulerOf(state, table)
  const spaced = old.cells.some(cell => cell !== cell.trim())
  return eachLine(state, table, (cells, kind) => {
    if (kind === 'ruler')
      while (cells.length < columns) cells.push(spaced ? ' --- ' : '---')
    return cells
  })
}

export const deleteColumn = (
  state: EditorState,
  table: Table,
  column: number
): Change[] =>
  eachLine(state, table, cells => cells.filter((_, i) => i !== column))

export const canMoveColumn = (table: Table, column: number, to: number) =>
  to >= 0 &&
  to < table.align.length &&
  column < table.align.length &&
  column !== to

export function moveColumn(
  state: EditorState,
  table: Table,
  column: number,
  to: number
): Change[] {
  if (!canMoveColumn(table, column, to)) return []
  return eachLine(state, table, cells => {
    if (Math.min(column, to) >= cells.length) return cells
    while (cells.length <= Math.max(column, to)) cells.push('  ')
    cells.splice(to, 0, ...cells.splice(column, 1))
    return cells
  })
}

export function setAlign(
  state: EditorState,
  table: Table,
  column: number,
  align: 'start' | 'center' | 'end'
): Change[] {
  const now = table.align[column] ?? 'none'
  const isStart = align === 'start' && (now === 'none' || now === 'start')
  if (isStart || align === now) return []
  const next = align === 'start' ? 'none' : align
  return eachLine(state, table, (cells, kind) => {
    const cell = cells[column]
    if (kind !== 'ruler' || cell === undefined) return cells
    const old = cell.trim()
    cells[column] = cell.replace(old, dashes(next, old.length))
    return cells
  })
}

// ---------------------------------------------------------------------------
// Many cells at once

/** `values` written from one cell on, with the rows and columns they need. */
export function fill(
  state: EditorState,
  table: Table,
  at: { row: number; column: number },
  values: readonly (readonly string[])[],
  newColumns: readonly Align[] // for columns that are not there yet
): Change[] {
  const width = Math.max(...values.map(row => row.length))
  const columns = Math.max(table.align.length, at.column + width)
  const old = rulerOf(state, table)
  const spaced = old.cells.some(cell => cell !== cell.trim())
  const put = (cells: string[], row: number, keep: boolean) => {
    values[row - at.row]?.forEach((value, i) => {
      const column = at.column + i
      while (cells.length <= column) cells.push('  ')
      const align = table.align[column] ?? 'none'
      cells[column] = filled(cells[column] ?? '', value, align, keep)
    })
    return cells
  }
  const changes = eachLine(state, table, (cells, kind, parts, row) => {
    if (kind === 'ruler')
      for (let i = cells.length; i < columns; i++) {
        const dash = dashes(newColumns[i - at.column] ?? 'none', 3)
        cells.push(spaced ? ` ${dash} ` : dash)
      }
    else if (row === 0) while (cells.length < columns) cells.push('  ')
    return kind === 'ruler' ? cells : put(cells, row, isAligned(old, parts))
  })
  const last = state.doc.line(table.last)
  const lastParts = partsOf(table, table.last, last.text)
  let more = ''
  for (let row = rowsOf(table); row < at.row + values.length; row++) {
    const keep = isAligned(old, lastParts)
    const cells = Array.from({ length: columns }, (_, i) =>
      blank(old, lastParts, i)
    )
    const parts = { ...old, cells: put(cells, row, keep) }
    more += `\n${joined({ ...parts, opens: true, closes: true })}`
  }
  if (more === '') return changes
  // The last line may have changed at its end, too.
  const end = changes.findIndex(change => change.to === last.to)
  const change = changes[end]
  if (change) changes[end] = { ...change, insert: change.insert + more }
  else changes.push({ from: last.to, insert: more })
  return changes
}

/** Takes what the cells say away; the cells stay. */
export const clear = (
  state: EditorState,
  table: Table,
  block: { top: number; bottom: number; left: number; right: number }
): Change[] =>
  eachLine(state, table, (cells, kind, parts, row) => {
    if (kind === 'ruler' || row < block.top || row > block.bottom) return cells
    const keep = isAligned(rulerOf(state, table), parts)
    return cells.map((cell, i) =>
      i < block.left || i > block.right || cell.trim() === ''
        ? cell
        : keep
          ? ' '.repeat(widthOf(cell))
          : '  '
    )
  })

/** A whole new table; the first of the rows is its head. */
export function newTable(
  rows: readonly (readonly string[])[],
  align: readonly Align[],
  prefix = ''
): string {
  const line = (cells: readonly string[]) =>
    `|${align.map((_, i) => ` ${cells[i] ?? ''} `).join('|')}|`
  const [head = [], ...body] = rows
  const ruler = line(align.map(a => dashes(a, 3)))
  return [line(head), ruler, ...body.map(line)].join(`\n${prefix}`)
}
