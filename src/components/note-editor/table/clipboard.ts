/** Copying cells out of a table, and pasting them into one or as a new one. */
import { isolateHistory, undo } from '@codemirror/commands'
import { syntaxTree } from '@codemirror/language'
import type { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { toast } from 'sonner'
import i18n from '@/i18n/config'
import { readWhole } from '../markdown/reading'
import { formulaAt, inCode } from '../math/context'
import { htmlToMarkdown } from '../paste/html-to-markdown'
import { writeBelow } from './below'
import { type Block, cursorPlace, goTo, selectedCells } from './cursor'
import { fill, newTable } from './edit'
import { structure } from './guard'
import { keepLast } from './kept'
import { clearSelected } from './keys'
import { fromCell } from './rows'
import {
  alignOf,
  readCells,
  type Values,
  writeHtml,
  writeTabs,
} from './spreadsheet'
import { rowAt, rowsOf, type Table, tableAt } from './tables'

const FOR_A_PASTE = 500 // ms

export function valuesOf(
  state: EditorState,
  { table, top, bottom, left, right }: Block
): Values {
  const rows: Values = []
  for (let row = top; row <= bottom; row++) {
    const { cells } = rowAt(state, table, row)
    const values: string[] = []
    for (let i = left; i <= right; i++) {
      const cell = cells[i]
      values.push(cell ? state.sliceDoc(cell.from, cell.to).trim() : '')
    }
    rows.push(values)
  }
  return rows
}

export const wholeTable = (table: Table): Block => ({
  table,
  top: 0,
  bottom: rowsOf(table) - 1,
  left: 0,
  right: table.columns - 1,
})

/** What a selection in a table puts on the clipboard; null if not in one. */
function copied(state: EditorState): { text: string; html: string } | null {
  const block = selectedCells(state)
  if (block) {
    const values = valuesOf(state, block)
    return { text: writeTabs(values), html: writeHtml(values) }
  }
  const { from, to } = state.selection.main
  const table = tableAt(state, from)
  if (!table || to > table.to) return null
  return { text: fromCell(state.sliceDoc(from, to)), html: '' }
}

function copy(event: ClipboardEvent, view: EditorView): boolean {
  const data = copied(view.state)
  if (!data || !event.clipboardData) return false
  event.preventDefault()
  // Without a selection the editor would copy the line, bars and all.
  if (view.state.selection.main.empty) return true
  event.clipboardData.setData('text/plain', data.text)
  if (data.html) event.clipboardData.setData('text/html', data.html)
  if (event.type === 'cut' && !clearSelected(view))
    view.dispatch(view.state.replaceSelection(''), {
      userEvent: 'delete.cut',
      scrollIntoView: true,
    })
  return true
}

// ---------------------------------------------------------------------------

/** Takes back this one step, as long as it is the last of our own. */
export function offerUndo(view: EditorView, text: string): void {
  const isLast = keepLast(view)
  toast(text, {
    action: {
      label: i18n.t('undo.undo'),
      onClick: () => {
        if (!isLast()) return void toast(i18n.t('noteTable.undoLater'))
        undo(view)
      },
    },
  })
}

function pasteInTable(view: EditorView, values: Values): boolean {
  const { state } = view
  const block = selectedCells(state)
  const at = block
    ? { table: block.table, row: block.top, column: block.left }
    : cursorPlace(state)
  if (!at) return false
  const { table, row, column } = at
  const isOver = values.some((cells, y) => {
    if (row + y >= rowsOf(table)) return false
    const old = rowAt(state, table, row + y).cells
    return cells.some((value, x) => {
      const cell = old[column + x]
      const text = cell ? state.sliceDoc(cell.from, cell.to).trim() : ''
      return text !== '' && text !== value
    })
  })
  view.dispatch({
    changes: fill(state, table, at, values, alignOf(values)),
    annotations: [structure.of(true), isolateHistory.of('full')],
    userEvent: 'input.paste',
  })
  const now = tableAt(view.state, table.from)
  const width = Math.max(...values.map(cells => cells.length))
  if (now)
    goTo(view, now, {
      row: row + values.length - 1,
      column: column + width - 1,
    })
  const count = values.length * width
  // As in a spreadsheet, but there one sees all of the sheet.
  const said = isOver ? 'noteTable.pastedOver' : 'noteTable.pasted'
  offerUndo(view, i18n.t(said, { count }))
  return true
}

/** The marks a further line needs to stay in the list or quote at `pos`. */
function prefixAt(state: EditorState, pos: number): string {
  const line = state.doc.lineAt(pos)
  let end = 0
  let node = syntaxTree(state).resolveInner(line.to, -1)
  for (;;) {
    const mark = node.name === 'ListItem' ? node.getChild('ListMark') : null
    if (mark && mark.from >= line.from)
      end = Math.max(end, mark.to + 1 - line.from)
    if (!node.parent) break
    node = node.parent
  }
  const quote = /^[\s>]*/.exec(line.text)?.[0] ?? ''
  const marks = line.text.slice(0, Math.max(end, quote.length))
  return marks.replace(/[^\s>]/g, ' ')
}

/** Puts a new table at the cursor, on lines of its own. */
export function insertTable(view: EditorView, values: Values): void {
  writeBelow(view)
  const { state } = view
  const { from, to } = state.selection.main
  const prefix = prefixAt(state, from)
  const first = state.doc.lineAt(from)
  const last = state.doc.lineAt(to)
  const before = state.sliceDoc(first.from, from)
  const after = state.sliceDoc(to, last.to)
  const lines = newTable(values, alignOf(values), prefix)
  const blank = `\n${prefix.trimEnd()}\n${prefix}`
  // In an empty line the marks are there already.
  const isFresh = before.trim().replace(/^(?:>\s*)+$/, '') === ''
  const above = first.number > 1 ? state.doc.line(first.number - 1).text : ''
  const lead = !isFresh ? blank : /[^\s>]/.test(above) ? `\n${prefix}` : ''
  const next =
    last.number < state.doc.lines ? state.doc.line(last.number + 1).text : ''
  const tail =
    after.trim() !== ''
      ? blank
      : /[^\s>]/.test(next)
        ? '\n' + prefix.trimEnd()
        : ''
  view.dispatch({
    changes: {
      from,
      to: after.trim() === '' ? last.to : to,
      insert: lead + lines + tail,
    },
    annotations: [structure.of(true), isolateHistory.of('full')],
    userEvent: 'input.paste',
  })
  const table = tableAt(view.state, from + lead.length)
  if (table) goTo(view, table, { row: 0, column: 0 })
}

/** Copied text as it reads in a cell: its lines are those of a page or a
 *  column there, so they are one. */
function oneLine(text: string, html: string): string {
  const markdown = html && htmlToMarkdown(html)
  return (markdown || text)
    .trim()
    .split(/\s*\n\s*/)
    .map(line => (markdown ? line.replace(BLOCK_SIGN, '') : line))
    .join(' ')
}
const BLOCK_SIGN = /^(?:#{1,6}|>|[-*+]|\d+[.)])\s+/

const insertText = (view: EditorView, text: string): boolean => {
  view.dispatch(view.state.replaceSelection(text), {
    userEvent: 'input.paste',
    scrollIntoView: true,
  })
  return true
}

/** Pastes `text` as cells if it holds some; false leaves it to the others. */
export function pasteCells(view: EditorView, text: string, html = ''): boolean {
  const { state } = view
  const { from } = state.selection.main
  if (formulaAt(state, from) || inCode(state, from)) return false
  const at = cursorPlace(state)
  const values = readCells(text, html, at !== null)
  if (!values) {
    const isPage = at !== null && /\n./.test(text.trim())
    return isPage && insertText(view, oneLine(text, html))
  }
  if (values.length === 1 && values[0]?.length === 1) {
    const cell = values[0][0] ?? ''
    return insertText(view, at ? cell : cell.replaceAll('<br>', ' '))
  }
  if (at) return pasteInTable(view, values)
  // In a list it would need the marks of that; as text it needs none.
  if (!readWhole(view, FOR_A_PASTE)) return false
  insertTable(view, values)
  offerUndo(view, i18n.t('noteTable.made', { count: values.length }))
  return true
}

export const tableClipboard = EditorView.domEventHandlers({
  copy,
  cut: copy,
  paste(event, view) {
    const text = event.clipboardData?.getData('text/plain') ?? ''
    const html = event.clipboardData?.getData('text/html') ?? ''
    if (!pasteCells(view, text, html)) return false
    event.preventDefault()
    return true
  },
})
