/**
 * The spaces before a number, and all of those around a text that an input
 * method writes. Both wait until the typing is done: an input method finds its
 * text again by its place, and a formula being completed by its positions. So
 * nothing left of the cursor may change under them. The spaces belong to the
 * same step for Undo.
 */
import { type EditorState, Transaction } from '@codemirror/state'
import { type EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { measureOf, type Measured, padLater, repad, structure } from './guard'
import { placeAt, rowAt, tableAt, textEnd } from './tables'

const DONE = 60 // ms after the end, when the editor has read the text

function cellAt(state: EditorState, pos: number) {
  const table = tableAt(state, pos)
  if (!table) return null
  const { row, column, cell } = placeAt(state, table, pos)
  if (!cell) return null
  const { line } = rowAt(state, table, row)
  const to = textEnd(cell, state.selection.main.head)
  return { table, column, cell: { ...cell, to }, line }
}

export const padding = ViewPlugin.fromClass(
  class {
    begun: Measured | null = null
    timer = 0

    constructor(readonly view: EditorView) {}

    update(update: ViewUpdate): void {
      const { changes, docChanged, transactions, startState } = update
      if (this.begun && docChanged) {
        const { pos } = this.begun
        const line = startState.doc.lineAt(pos)
        const isOthers =
          transactions.some(tr => tr.annotation(Transaction.remote)) &&
          changes.touchesRange(line.from, line.to) !== false
        // Another program wrote in the row: its spaces are not ours to count.
        if (isOthers) this.begun = null
        else this.begun.pos = changes.mapPos(pos, -1)
      }
      for (const effect of transactions.flatMap(tr => tr.effects)) {
        if (!effect.is(padLater)) continue
        this.begun ??= effect.value
        if (!this.view.compositionStarted) queueMicrotask(() => this.settle())
      }
    }

    start(): void {
      window.clearTimeout(this.timer)
      const { state } = this.view
      const { head } = state.selection.main
      const at = cellAt(state, head)
      // One right after the other in the same cell is one to us.
      const last = this.begun && at && cellAt(state, this.begun.pos)
      if (last?.cell.start === at?.cell.start && last) return
      this.begun = null
      const measure =
        at && measureOf(state, at.table, at.line, at.cell, at.column)
      if (!measure) return
      const width = measure(state.sliceDoc(at.cell.from, at.cell.to))
      this.begun = { pos: at.cell.from, measure, width }
    }

    end(): void {
      window.clearTimeout(this.timer)
      if (this.begun) this.timer = window.setTimeout(() => this.settle(), DONE)
    }

    settle(): void {
      const { begun, view } = this
      const { state } = view
      this.begun = null
      const at = begun && cellAt(state, begun.pos)
      if (!at || !view.dom.isConnected) return
      const now = begun.measure(state.sliceDoc(at.cell.from, at.cell.to))
      const isEnd = at.table.align[at.column] === 'end'
      const changes = repad(at.cell, now - begun.width, isEnd)
      if (now !== begun.width && changes.length > 0)
        view.dispatch({
          changes,
          annotations: structure.of(true),
          userEvent: 'input.type.compose',
        })
    }

    destroy(): void {
      window.clearTimeout(this.timer)
    }
  },
  {
    eventHandlers: {
      compositionstart() {
        this.start()
      },
      compositionend() {
        this.end()
      },
    },
  }
)
