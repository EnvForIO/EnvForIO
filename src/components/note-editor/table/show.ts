/**
 * Draws a table from its own lines: every line of its Markdown is a row, and
 * CSS lays the pieces between the bars out as cells. Nothing stands in for
 * the text, so the cursor, typing with any keyboard, Undo, changes from
 * outside and a search all work in a cell as they do in a paragraph.
 *
 * The lines are in two boxes: the outer one keeps the place of the table in
 * lists and quotes, the inner one scrolls sideways.
 */
import { syntaxTree } from '@codemirror/language'
import {
  type EditorState,
  type Extension,
  Prec,
  type Range,
  type RangeSet,
} from '@codemirror/state'
import {
  BlockWrapper,
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from '@codemirror/view'
import { activeOf, hasCursor } from '../preview/active'
import { drawnInLines } from '../preview/safe'
import { unwritten } from './below'
import { type Block, cursorPlace, selectedCells } from './cursor'
import type { Align } from './rows'
import {
  rowAt,
  rowsOf,
  type Table,
  tableField,
  tables,
  tablesOf,
  textEnd,
} from './tables'

const WIDE = 6 // columns; with more, the table scrolls and the first stays

// ---------------------------------------------------------------------------
// The boxes, and the |---| line, which is not shown

const outer = (table: Table) =>
  BlockWrapper.create({
    tagName: 'div',
    rank: 100,
    attributes: {
      class: table.quoted ? 'note-cells note-cells-quoted' : 'note-cells',
      style: `--level: ${table.level}`,
      'data-mark': /^[-*+]$/.test(table.mark) ? '•' : table.mark,
    },
  })
const inner = (table: Table) =>
  BlockWrapper.create({
    tagName: 'div',
    attributes: {
      class: `note-cells-scroll${table.columns > WIDE ? ' note-cells-wide' : ''}`,
      style: `--columns: ${table.columns}`,
      role: 'table',
    },
  })

const wrappers = (state: EditorState) =>
  BlockWrapper.set(
    tablesOf(state)
      .filter(table => !table.source)
      .flatMap(table => [
        outer(table).range(table.from, table.to),
        inner(table).range(table.from, table.to),
      ]),
    true
  )

const noLine = Decoration.replace({ block: true })
const rulers = (state: EditorState) =>
  Decoration.set(
    tablesOf(state)
      .filter(table => !table.source)
      .map(({ first }) => state.doc.line(first + 1))
      .map(line => noLine.range(line.from, line.to))
  )

// ---------------------------------------------------------------------------
// The cells

const hidden = Decoration.replace({})
// What stands between two cells is not seen, but keeps its place, by which the
// editor measures lines and finds what was clicked. As a widget, which cannot be edited, it would draw
// the cursor out of the cell beside it.
const bars: Decoration[] = [] // by the column they stand before
const barBefore = (column: number) =>
  (bars[column] ??= Decoration.mark({
    class: 'note-cells-bar',
    attributes: { style: `grid-column: ${column + 1}` },
  }))
const lastBar = Decoration.mark({ class: 'note-cells-bar note-cells-last' })
const head = Decoration.line({
  class: 'note-cells-row note-cells-head',
  attributes: { role: 'row' },
})
const body = Decoration.line({
  class: 'note-cells-row',
  attributes: { role: 'row' },
})

type Look = '' | 'on' | 'picked'

const looks = (look: Look) => (look ? ` note-cell-${look}` : '')
const marks = new Map<string, Decoration>()

function markOf(
  isHead: boolean,
  column: number,
  align: Align,
  outside: boolean,
  look: Look
) {
  const key = `${isHead} ${column} ${align} ${outside} ${look}`
  let mark = marks.get(key)
  if (!mark) {
    mark = Decoration.mark({
      class: `note-cell note-cell-${align}${outside ? ' note-cell-outside' : ''}${looks(look)}`,
      attributes: {
        role: isHead ? 'columnheader' : 'cell',
        style: `--own: var(--column-${column})`, // see widths.ts
      },
      inclusive: true,
    })
    marks.set(key, mark)
  }
  return mark
}

/** A cell that is not in the text: a click puts the cursor there. */
class UnwrittenCell extends WidgetType {
  constructor(
    readonly column: number,
    readonly look: Look
  ) {
    super()
  }

  override eq(other: UnwrittenCell): boolean {
    return other.column === this.column && other.look === this.look
  }

  override toDOM(): HTMLElement {
    const cell = document.createElement('span')
    cell.className = `note-cell note-cell-unwritten${looks(this.look)}`
    cell.dataset['column'] = String(this.column)
    cell.setAttribute('role', 'cell')
    return cell
  }

  override ignoreEvent(): boolean {
    return false
  }
}

/** `<br>`, the only way to write a line break in a cell. */
class LineBreak extends WidgetType {
  override eq(): boolean {
    return true
  }

  override toDOM(): HTMLElement {
    const box = document.createElement('span')
    box.append(document.createElement('br'))
    return box
  }
}
const lineBreak = Decoration.replace({ widget: new LineBreak() })

interface Shown {
  cells: DecorationSet
  /** The backslash before a bar in a cell, which is only for the table. */
  signs: DecorationSet
  /** What the cursor goes over and Backspace takes in one step. */
  atoms: RangeSet<Decoration>
}

function build(view: EditorView): Shown {
  const { state } = view
  const found: Range<Decoration>[] = []
  const signs: Range<Decoration>[] = []
  const atoms: Range<Decoration>[] = []
  const hide = (from: number, to: number, mark: Decoration) => {
    if (to <= from) return
    found.push(mark.range(from, to))
    atoms.push(hidden.range(from, to))
  }
  const isActive = hasCursor(state)
  const cursor = isActive ? cursorPlace(state) : null
  const cursorAt = state.selection.main.head
  const block = isActive ? selectedCells(state) : null

  for (const table of tablesOf(state)) {
    if (table.source) continue
    let next = 0 // ranges may meet in a row
    for (const { from, to } of view.visibleRanges) {
      if (from > table.to || to < table.from) continue
      const top = state.doc.lineAt(Math.max(from, table.from)).number
      const bottom = state.doc.lineAt(Math.min(to, table.to)).number
      const first = Math.max(next, top - table.first - 1)
      const last = Math.min(rowsOf(table) - 1, bottom - table.first - 1)
      next = Math.max(next, last + 1)
      for (let row = first; row <= last; row++) {
        const look = (column: number): Look => {
          if (block?.table === table)
            return isIn(block, row, column) ? 'picked' : ''
          const { table: at, row: r, column: c } = cursor ?? {}
          return at === table && r === row && c === column ? 'on' : ''
        }
        drawRow(row, table, look)
      }
    }
  }

  function drawRow(row: number, table: Table, look: (column: number) => Look) {
    const { line, cells } = rowAt(state, table, row)
    found.push((row === 0 ? head : body).range(line.from))
    let at = line.from
    cells.forEach((cell, column) => {
      const align = table.align[column] ?? 'none'
      const isOutside = column >= table.align.length
      // An empty cell shows one of its spaces, for the cursor to stand in.
      const end = look(column) === 'on' ? textEnd(cell, cursorAt) : cell.to
      const isEmpty = cell.from === end
      const to = isEmpty ? Math.min(cell.from + 1, cell.end) : end
      hide(at, cell.from, barBefore(column))
      if (to === cell.from) {
        const widget = new UnwrittenCell(column, look(column))
        found.push(Decoration.widget({ widget, side: 1 }).range(to))
      } else {
        const mark = markOf(row === 0, column, align, isOutside, look(column))
        found.push(mark.range(cell.from, to))
        const text = state.sliceDoc(cell.from, to)
        for (const { index } of text.matchAll(/\\\|/g)) {
          signs.push(hidden.range(cell.from + index, cell.from + index + 1))
          atoms.push(hidden.range(cell.from + index, cell.from + index + 2))
        }
        for (const { index, 0: tag } of text.matchAll(/<br\s*\/?>/gi)) {
          const from = cell.from + index
          // Not in `code`, where it stands for itself.
          if (syntaxTree(state).resolve(from, 1).name !== 'HTMLTag') continue
          signs.push(lineBreak.range(from, from + tag.length))
          atoms.push(hidden.range(from, from + tag.length))
        }
      }
      at = to
    })
    hide(at, line.to, lastBar)
    for (let column = cells.length; column < table.columns; column++) {
      const widget = new UnwrittenCell(column, look(column))
      found.push(Decoration.widget({ widget, side: 1 + column }).range(line.to))
    }
  }

  return {
    cells: drawnInLines(state.doc, found),
    signs: drawnInLines(state.doc, signs),
    atoms: Decoration.set(atoms, true),
  }
}

const isIn = (
  { top, bottom, left, right }: Block,
  row: number,
  column: number
) => row >= top && row <= bottom && column >= left && column <= right

const cells = ViewPlugin.fromClass(
  class {
    shown: Shown

    constructor(view: EditorView) {
      this.shown = build(view)
    }

    update(update: ViewUpdate): void {
      const { state, startState, docChanged, viewportChanged } = update
      const isStale =
        docChanged ||
        viewportChanged ||
        tablesOf(state) !== tablesOf(startState) ||
        activeOf(state) !== activeOf(startState) ||
        state.field(unwritten, false) !== startState.field(unwritten, false)
      if (isStale && (tablesOf(state).length || tablesOf(startState).length))
        this.shown = build(update.view)
    }
  },
  {
    provide: plugin => [
      // Within all other marks, which it would cut in two.
      Prec.highest(
        EditorView.decorations.of(
          view => view.plugin(plugin)?.shown.signs ?? Decoration.none
        )
      ),
      // Around all other marks: every cell has to stay one element.
      EditorView.outerDecorations.of(
        view => view.plugin(plugin)?.shown.cells ?? Decoration.none
      ),
      EditorView.atomicRanges.of(
        view => view.plugin(plugin)?.shown.atoms ?? Decoration.none
      ),
    ],
  }
)

/** Tables drawn, to read; `table/index.ts` adds what edits them. */
export const tablePreview: Extension = [
  tables,
  EditorView.blockWrappers.compute([tableField], wrappers),
  EditorView.decorations.compute([tableField], rulers),
  cells,
]
