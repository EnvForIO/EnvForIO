/**
 * Where the buttons of a table stand: the bar at the table with the cursor,
 * and at the row and column pointed at a grip to drag and a plus. React draws
 * them (`TableTools.tsx`) and hears only when they belong to another cell;
 * where that is, it says in CSS variables, so typing renders nothing.
 */
import type { EditorState } from '@codemirror/state'
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { activeOf, hasCursor } from '../preview/active'
import { cursorPlace, selectedCells } from './cursor'
import type { PlaceInTable } from './kept'
import type { Align } from './rows'
import { placeAt, rowsOf, type Table, tableAt, tablesOf } from './tables'

const NEAR = 28 // px around a table that still point at it
const TALL = 200 // px; the bar of a taller table can stand over it
const BAR = 38 // px, its height

export interface At {
  /** Where the table begins; ask `tableAt` for the table itself. */
  from: number
  row: number
  column: number
  rows: number
  columns: number
  align: Align
}

export interface Tools {
  /** The cell with the cursor. */
  cursor: At | null
  /** The one the grips are for. */
  grips: At | null
  /** Tables shown as Markdown that can be drawn again. */
  source: number | null
}

/** The table shown as Markdown that has the cursor. */
export function openSource(state: EditorState): Table | undefined {
  const { head } = state.selection.main
  return tablesOf(state).find(t => t.source && t.from <= head && t.to >= head)
}

const NONE: Tools = { cursor: null, grips: null, source: null }

const same = (a: Tools, b: Tools) => JSON.stringify(a) === JSON.stringify(b)

const at = (table: Table, row: number, column: number): At => ({
  from: table.from,
  row,
  column,
  rows: rowsOf(table),
  columns: table.columns,
  align: table.align[column] ?? 'none',
})

export const rowElements = (box: Element) =>
  box.querySelectorAll<HTMLElement>('.note-cells-row')

/** The row an element of the page stands for. */
export function rowOfElement(view: EditorView, table: Table, row: Element) {
  return placeAt(view.state, table, view.posAtDOM(row)).row
}

class TableToolsPlugin {
  /** React draws in here; it scrolls with the text. */
  readonly dom = document.createElement('div')
  private tools = NONE
  private readonly listeners = new Set<() => void>()
  private pointed: HTMLElement | null = null // the cell
  /** A drag is on, or a menu open: everything stays where it is. */
  private held = false

  constructor(readonly view: EditorView) {
    this.dom.className = 'note-cells-tools'
    view.scrollDOM.append(this.dom)
    view.scrollDOM.addEventListener('mousemove', this.point)
    view.scrollDOM.addEventListener('mouseleave', this.leave)
    // In the capture phase: also the tables that scroll sideways.
    document.addEventListener('scroll', this.scrolled, true)
    this.measure()
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
  snapshot = () => this.tools

  /** The cell the bar or the grips are for, as the note is now. */
  place(what: 'cursor' | 'grips'): PlaceInTable | null {
    const cursor = cursorPlace(this.view.state)
    return what === 'cursor' ? cursor : (this.pointedAt() ?? cursor)
  }

  hold(held: boolean): void {
    this.held = held
    this.measure()
  }

  update(update: ViewUpdate): void {
    const { state, startState, docChanged, selectionSet } = update
    if (
      docChanged ||
      selectionSet ||
      update.geometryChanged ||
      tablesOf(state) !== tablesOf(startState) ||
      activeOf(state) !== activeOf(startState)
    )
      this.measure()
  }

  private readonly point = (event: MouseEvent) => {
    if (this.held || event.buttons !== 0) return
    const target = event.target as Element
    if (this.dom.contains(target)) return
    const cell = target.closest<HTMLElement>('.note-cell')
    if (cell === this.pointed && cell) return
    if (!cell && this.pointed?.isConnected) {
      const box = this.pointed
        .closest('.note-cells-scroll')
        ?.getBoundingClientRect()
      const { clientX: x, clientY: y } = event
      const isNear =
        box &&
        x > box.left - NEAR &&
        x < box.right + NEAR &&
        y > box.top - NEAR &&
        y < box.bottom + NEAR
      if (isNear) return
    }
    if (!cell && !this.pointed) return
    this.pointed = cell
    this.measure()
  }

  private readonly leave = () => {
    if (this.held || !this.pointed) return
    this.pointed = null
    this.measure()
  }

  private readonly scrolled = (event: Event) => {
    const box = event.target as Element
    if (!this.view.contentDOM.contains(box) && box !== this.view.scrollDOM)
      return
    if (this.tools !== NONE) this.measure()
  }

  measure(): void {
    if (tablesOf(this.view.state).length === 0 && this.tools === NONE) return
    this.view.requestMeasure({
      key: this,
      read: () => this.read(),
      write: ({ tools, places }) => {
        for (const [name, value] of Object.entries(places))
          this.dom.style.setProperty(`--${name}`, `${Math.round(value)}px`)
        if (same(tools, this.tools)) return
        this.tools = tools
        for (const listener of this.listeners) listener()
      },
    })
  }

  /** The cell that is drawn as `element`. */
  private pointedAt(): PlaceInTable | null {
    const { pointed, view } = this
    const line = pointed?.closest('.note-cells-row')
    if (!pointed?.isConnected || !line) return null
    const table = tableAt(view.state, view.posAtDOM(line))
    if (!table) return null
    const cells = [...line.querySelectorAll(':scope > .note-cell')]
    const row = rowOfElement(view, table, line)
    return { table, row, column: cells.indexOf(pointed) }
  }

  private read(): { tools: Tools; places: Record<string, number> } {
    const { view, held } = this
    const { state } = view
    const places: Record<string, number> = {}
    const page = view.scrollDOM.getBoundingClientRect()
    const x = (value: number) => value - page.left + view.scrollDOM.scrollLeft
    const y = (value: number) => value - page.top + view.scrollDOM.scrollTop
    const isActive = hasCursor(state)
    const cursor = isActive ? cursorPlace(state) : null
    const pointed = this.pointedAt()
    const gripped = pointed ?? cursor

    const boxOf = (table: Table) => {
      const from = Math.max(table.from, view.viewport.from)
      if (from > table.to) return null
      const { node } = view.domAtPos(from)
      const element = node instanceof Element ? node : node.parentElement
      return element?.closest<HTMLElement>('.note-cells-scroll') ?? null
    }
    let bar: Table | null = null
    if (cursor) {
      const box = boxOf(cursor.table)?.getBoundingClientRect()
      if (box) {
        bar = cursor.table
        const below = box.bottom + 4
        const lowest = page.bottom - BAR - 8
        const highest = box.height > TALL ? box.top + 40 : below
        places['bar-top'] = y(Math.max(highest, Math.min(below, lowest)))
        places['bar-end'] = x(Math.min(box.right, page.right - 8))
      }
    }
    let grips: At | null = null
    if (gripped) {
      const { table, row, column } = gripped
      const box = boxOf(table)
      const line =
        box &&
        [...rowElements(box)].find(r => rowOfElement(view, table, r) === row)
      const cell = line?.querySelectorAll(':scope > .note-cell')[column]
      if (box && cell) {
        const all = box.getBoundingClientRect()
        const one = cell.getBoundingClientRect()
        grips = at(table, row, column)
        places['table-top'] = y(all.top)
        places['table-start'] = x(all.left)
        places['table-end'] = x(all.right)
        places['table-bottom'] = y(all.bottom)
        places['row-top'] = y(one.top + (one.height - 24) / 2)
        // A column can be scrolled out of the table.
        const middle = one.left + (one.width - 28) / 2
        places['column-start'] = x(
          Math.max(all.left, Math.min(all.right - 28, middle))
        )
      }
    }
    const open = isActive ? openSource(state) : undefined
    if (open) {
      const block = view.lineBlockAt(open.to)
      places['source-top'] = y(view.documentTop + block.bottom + 4)
    }
    const block = selectedCells(state)
    const tools: Tools = {
      cursor: bar && cursor ? at(bar, cursor.row, cursor.column) : null,
      grips: block && !pointed ? null : grips,
      source: open?.from ?? null,
    }
    return { tools: held ? this.tools : tools, places }
  }

  destroy(): void {
    document.removeEventListener('scroll', this.scrolled, true)
    this.view.scrollDOM.removeEventListener('mousemove', this.point)
    this.view.scrollDOM.removeEventListener('mouseleave', this.leave)
    this.dom.remove()
  }
}

export const tableTools = ViewPlugin.fromClass(TableToolsPlugin)
export type TableToolsHost = TableToolsPlugin

/** How far a table wider than its box has to go for this cell to be seen. */
export function awayInTable(cell: Element | null | undefined) {
  const box = cell?.closest<HTMLElement>('.note-cells-scroll')
  if (!cell || !box || box.scrollWidth <= box.clientWidth) return null
  const one = cell.getBoundingClientRect()
  const all = box.getBoundingClientRect()
  const first = cell.parentElement?.querySelector('.note-cell')
  const isWide = box.classList.contains('note-cells-wide')
  // The first column of a wide table stays, and covers what is under it.
  const cover =
    isWide && first && first !== cell ? first.getBoundingClientRect().width : 0
  const start = one.left - all.left - cover
  const end = one.right - all.right
  return { box, by: start < 0 ? start : end > 0 ? Math.min(end, start) : 0 }
}

/** The cell with the cursor is brought in sight. */
export const sideways = EditorView.updateListener.of(update => {
  const { view, state, selectionSet, docChanged } = update
  if ((!selectionSet && !docChanged) || !cursorPlace(state)) return
  view.requestMeasure({
    key: 'note-cells-sideways',
    read: () => awayInTable(view.contentDOM.querySelector('.note-cell-on')),
    write: found => {
      if (found?.by) found.box.scrollLeft += found.by
    },
  })
})
