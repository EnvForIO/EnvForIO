/**
 * Which tables a note has, for everything else in this folder. The text is
 * the one truth: this is only read from the syntax tree, and made anew with
 * every change of it.
 */
import {
  ensureSyntaxTree,
  syntaxTree,
  syntaxTreeAvailable,
} from '@codemirror/language'
import {
  type ChangeDesc,
  type EditorState,
  type Extension,
  StateEffect,
  StateField,
  type Text,
} from '@codemirror/state'
import type { SyntaxNode, Tree } from '@lezer/common'
import { activeOf, activeRanges } from '../preview/active'
import { type Align, alignments, type Cell, rowOf } from './rows'

export interface Table {
  /** From the start of its first line to the end of its last. */
  from: number
  to: number
  /** Numbers of lines; the |---| line is the second. */
  first: number
  last: number
  align: readonly Align[] // one for each column of the |---| line
  /** That many, or more if a row has more cells. */
  columns: number
  /** How long the marks of a list or quote before its first row are. */
  indent: number
  /** How deep it is in lists and quotes, and whether in a quote. */
  level: number
  quoted: boolean
  /** The "-" or "1." before a table that begins its item. */
  mark: string
  /** Shown as Markdown: asked for, or its |---| line is being typed. */
  source: boolean
}

/** Where a row's own text starts: behind the marks of a list or quote. */
export function startOfRow(
  table: Pick<Table, 'first' | 'indent' | 'quoted'>,
  line: number,
  text: string
): number {
  if (line === table.first) return table.indent
  const signs = table.quoted ? /^[\s>]*/ : /^\s*/
  return signs.exec(text)?.[0].length ?? 0
}

type Around = Pick<Table, 'indent' | 'level' | 'quoted' | 'mark'>

function read(doc: Text, node: SyntaxNode): Table {
  const line = doc.lineAt(node.from)
  let level = 0
  let quoted = false
  for (let up = node.parent; up; up = up.parent) {
    if (up.name === 'Blockquote') quoted = true
    if (up.name === 'Blockquote' || up.name === 'ListItem') level++
  }
  const indent = node.from - line.from
  const mark = line.text.slice(0, indent).replace(/[\s>]/g, '')
  const around = { indent, level, quoted, mark }
  return measured(doc, line.number, doc.lineAt(node.to).number, around)
}

/** The table in these lines, as their text has it now. */
function measured(
  doc: Text,
  first: number,
  last: number,
  around: Around
): Table {
  const at = { first, ...around }
  let align: Align[] = []
  let columns = 0
  const lines = doc.iterLines(first, last + 1)
  for (let n = first; !lines.next().done; n++) {
    const text = lines.value
    const start = startOfRow(at, n, text)
    if (n === first + 1) align = alignments(text.slice(start))
    columns = Math.max(columns, rowOf(text, start).cells.length)
  }
  return {
    ...at,
    from: doc.line(first).from,
    to: doc.line(last).to,
    last,
    align,
    columns,
    source: false,
  }
}

const CONTAINERS = /^(Blockquote|BulletList|OrderedList|ListItem)$/

function findTables(state: EditorState, tree: Tree): Table[] {
  const { doc } = state
  const found: Table[] = []
  tree.iterate({
    enter: ({ name, from, to, node }) => {
      if (name === 'Document') return true
      if (name === 'Table') found.push(read(doc, node))
      // Runs on every key: a long list without a table is not gone through.
      return CONTAINERS.test(name) && doc.sliceString(from, to).includes('|')
    },
  })
  return found
}

// ---------------------------------------------------------------------------

/** "Edit as Markdown" for the table there, and back. */
export const showSource = StateEffect.define<{ pos: number; on: boolean }>({
  map: ({ pos, on }, changes) => ({ pos: changes.mapPos(pos, 1), on }),
})

interface Tables {
  tree: Tree
  /** Places in the tables that were asked for as Markdown. */
  asked: readonly number[]
  list: readonly Table[]
}

function withSource(
  state: EditorState,
  list: readonly Table[],
  asked: readonly number[]
): readonly Table[] {
  // The |---| line of a drawn table is hidden, so with the cursor in it the
  // table is still being typed.
  const cursor = activeOf(state).find(range => range.from === range.to)
  const line = cursor ? state.doc.lineAt(cursor.from).number : 0
  const isSource = ({ first, from, to }: Table) =>
    line === first + 1 || asked.some(pos => pos >= from && pos <= to)
  if (list.every(table => table.source === isSource(table))) return list
  return list.map(table => ({ ...table, source: isSource(table) }))
}

/** A table that was there before a change, in a part of the note that nobody
 *  has read since: for the one who types in it it is still one. */
function followed(
  doc: Text,
  changes: ChangeDesc,
  { from, to, ...before }: Table
): Table[] {
  const first = doc.lineAt(changes.mapPos(from, -1)).number
  const end = doc.lineAt(changes.mapPos(to, 1)).number
  // It ends at the first empty line, one from a new paragraph for example.
  let last = first
  while (last < end && /[^\s>]/.test(doc.line(last + 1).text)) last++
  if (last === first) return []
  const table = measured(doc, first, last, before)
  return table.align.length > 0 ? [table] : []
}

/**
 * On a busy computer the parser gives up after a moment and goes on later.
 * The tables there were must not turn into Markdown for that moment, under
 * the hands of who types in one, so it gets more time for them.
 */
function parsedAsBefore(
  state: EditorState,
  changes: ChangeDesc,
  list: readonly Table[]
): Tree {
  const last = list.at(-1)
  const end = last && Math.min(state.doc.length, changes.mapPos(last.to, 1))
  const tree = end === undefined ? null : ensureSyntaxTree(state, end, 200)
  return tree ?? syntaxTree(state)
}

const field = StateField.define<Tables>({
  create(state) {
    const tree = syntaxTree(state)
    return { tree, asked: [], list: findTables(state, tree) }
  },
  update(value, tr) {
    let { asked, list } = value
    if (tr.docChanged && asked.length > 0)
      asked = asked.map(pos => tr.changes.mapPos(pos, 1))
    const tree = tr.docChanged
      ? parsedAsBefore(tr.state, tr.changes, list)
      : syntaxTree(tr.state)
    if (tr.docChanged || tree !== value.tree) {
      list = findTables(tr.state, tree)
      const { doc } = tr.state
      if (value.list.length > 0 && !syntaxTreeAvailable(tr.state, doc.length))
        list = [
          ...list,
          ...value.list
            .filter(t => tr.changes.mapPos(t.from, -1) >= tree.length)
            .flatMap(table => followed(doc, tr.changes, table)),
        ]
    }
    for (const effect of tr.effects) {
      if (!effect.is(showSource)) continue
      const { pos, on } = effect.value
      const table = list.find(t => t.from <= pos && t.to >= pos)
      const others = asked.filter(p => !table || p < table.from || p > table.to)
      asked = on ? [...others, pos] : others
    }
    const isSame =
      list === value.list &&
      asked === value.asked &&
      activeOf(tr.state) === activeOf(tr.startState)
    if (!isSame) list = withSource(tr.state, list, asked)
    return isSame && tree === value.tree ? value : { tree, asked, list }
  },
})

export { field as tableField }
export const tables: Extension = [activeRanges, field]

export const tablesOf = (state: EditorState): readonly Table[] =>
  state.field(field, false)?.list ?? []

/** The drawn table that holds `pos`. */
export function tableAt(state: EditorState, pos: number): Table | null {
  const table = tablesOf(state).find(t => t.from <= pos && t.to >= pos)
  return table && !table.source ? table : null
}

// ---------------------------------------------------------------------------
// Cells, by the numbers of their row and column. Row 0 is the head; the
// |---| line has no number.

export interface Place {
  row: number
  column: number
}

export const rowsOf = (table: Table) => table.last - table.first
export const lineOfRow = (table: Table, row: number) =>
  table.first + (row === 0 ? 0 : row + 1)

/** A row, with its positions counted in the note. Numbers, which are set to
 *  the end of a column, begin at the end of an empty cell. */
export function rowAt(state: EditorState, table: Table, row: number) {
  const line = state.doc.line(lineOfRow(table, row))
  const start = startOfRow(table, line.number, line.text)
  const found = rowOf(line.text, start)
  const inNote = ({ from, to, start, end }: Cell, column: number): Cell => {
    const isAtEnd = from === to && table.align[column] === 'end'
    const at = isAtEnd ? Math.max(from, end - 1) : from
    return {
      from: line.from + at,
      to: line.from + (isAtEnd ? at : to),
      start: line.from + start,
      end: line.from + end,
    }
  }
  return { ...found, line, cells: found.cells.map(inNote) }
}

export interface PlaceInText extends Place {
  /** Null in a row that has no cell at all. */
  cell: Cell | null
  /**
   * Else `pos` is at a bar, or before the text of the cell. Behind the text
   * is inside: a space just typed there is one until the next word follows.
   */
  isInside: boolean
}

export function placeAt(
  state: EditorState,
  table: Table,
  pos: number
): PlaceInText {
  const { number } = state.doc.lineAt(pos)
  const row = Math.max(0, number - table.first - 1)
  const { cells } = rowAt(state, table, row)
  const after = cells.findIndex(cell => pos <= cell.end)
  const isRuler = number === table.first + 1
  const column = after < 0 || isRuler ? Math.max(0, cells.length - 1) : after
  const cell = cells[column] ?? null
  const isInside =
    cell !== null && !isRuler && pos >= cell.from && pos <= cell.end
  return { row, column, cell, isInside }
}

/** What a cell says, with the spaces typed last at the cursor. */
export function textEnd({ to, end }: Cell, head: number): number {
  return head > to && head <= end ? head : to
}
