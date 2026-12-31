/**
 * The columns of a long table. Only the rows near the ones in sight are in
 * the page, so columns as wide as those would change while one scrolls.
 * Instead every cell of the table is measured, roughly, by its text.
 */
import type { EditorState } from '@codemirror/state'
import { type EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { fromCell } from './rows'
import { rowAt, rowsOf, type Table, tableAt, tablesOf } from './tables'

const LONG = 30 // rows; all of a shorter table is in the page
const PADDING = 22 // px, as in note-editor.css
const LEAST = 56 // px, there too
const MOST = 260 // px, of a column in a table that scrolls

/** What a cell shows, more or less. */
const shown = (cell: string): string =>
  fromCell(cell)
    .replace(/!?\[\[(?:[^\]|]*\|)?([^\]|]*)\]\]/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\\[a-zA-Z]+|[*_`$~=^{}\\]/g, '')

const context = document.createElement('canvas')

class Widths {
  private readonly known = new Map<string, number[]>() // by the text of a row
  private font = ''
  private letter = 0 // px, how wide one was when the font was read

  constructor(readonly view: EditorView) {
    this.docViewUpdate()
  }

  update({ docChanged }: ViewUpdate): void {
    if (docChanged && this.known.size > 5000) this.known.clear()
  }

  /** Right after the page has the new rows, before it lays them out. */
  docViewUpdate(): void {
    const { state, contentDOM } = this.view
    if (!tablesOf(state).some(isLong)) return
    this.readFont()
    for (const box of contentDOM.querySelectorAll<HTMLElement>(
      '.note-cells-scroll'
    )) {
      const row = box.querySelector('.note-cells-row')
      const table = row && tableAt(state, this.view.posAtDOM(row))
      const widest = table && isLong(table) ? this.widest(state, table) : []
      // In a table that scrolls a column is as wide as its widest cell, and
      // every cell of it can be told to be that wide; the others share.
      const isWide = box.classList.contains('note-cells-wide')
      const own = isWide ? widest.map(width => Math.min(width, MOST)) : []
      const last = Number(box.dataset['own'] ?? 0)
      for (let i = 0; i < Math.max(own.length, last); i++)
        box.style.setProperty(`--column-${i}`, own[i] ? `${own[i]}px` : '')
      if (own.length !== last) box.dataset['own'] = String(own.length)
      const columns = isWide ? '' : shares(widest)
      if (box.style.gridTemplateColumns !== columns)
        box.style.gridTemplateColumns = columns
    }
  }

  private widest(state: EditorState, table: Table): number[] {
    const widest = Array<number>(table.columns).fill(LEAST)
    for (let row = 0; row < rowsOf(table); row++)
      this.row(state, table, row).forEach((width, i) => {
        widest[i] = Math.max(widest[i] ?? 0, width)
      })
    return widest
  }

  private row(state: EditorState, table: Table, row: number): number[] {
    const { line, cells } = rowAt(state, table, row)
    const key = `${row === 0 ? 'h' : ''}${line.text}`
    const known = this.known.get(key)
    if (known) return known
    const pen = context.getContext('2d')
    if (!pen) return []
    pen.font = row === 0 ? `600 ${this.font}` : this.font
    const widths = cells.map(({ from, to }) =>
      Math.ceil(
        // A little more: digits of one width take more room than here.
        pen.measureText(shown(state.sliceDoc(from, to))).width * 1.04 + PADDING
      )
    )
    this.known.set(key, widths)
    return widths
  }

  /** Again when the size of the text was changed in Settings. */
  private readFont(): void {
    const letter = this.view.defaultCharacterWidth
    if (letter === this.letter) return
    const cell = this.view.contentDOM.querySelector('.note-cell')
    if (!cell) return
    const { fontSize, fontFamily } = getComputedStyle(cell)
    this.letter = letter
    this.font = `${fontSize} ${fontFamily}`
    this.known.clear()
  }
}

/** Each as wide as its text, or its part of the room if there is not enough. */
function shares(widest: readonly number[]): string {
  const all = widest.reduce((sum, width) => sum + width, 0)
  return widest
    .map(width => {
      const share = ((width / all) * 100).toFixed(1)
      return `minmax(min(${width}px, ${share}%), auto)`
    })
    .join(' ')
}

const isLong = (table: Table) => !table.source && rowsOf(table) > LONG

export const longTables = ViewPlugin.fromClass(Widths)
