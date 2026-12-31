/**
 * What the menus of a table offer, for the bar at the table, for the grips
 * and for the right-click menu. Make them when the menu opens: each action
 * finds its cell again when it runs, and does nothing if another program has
 * changed the table meanwhile.
 */
import { isolateHistory } from '@codemirror/commands'
import type { EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  CodeIcon,
  CopyIcon,
  type LucideIcon,
  Trash2Icon,
} from 'lucide-react'
import { toast } from 'sonner'
import type { ParseKeys } from 'i18next'
import i18n from '@/i18n/config'
import { isReadyToChange } from '../markdown/reading'
import { insertTable, offerUndo, valuesOf, wholeTable } from './clipboard'
import { cursorPlace } from './cursor'
import {
  addColumn,
  addRow,
  canMoveColumn,
  canMoveRow,
  type Change,
  deleteColumn,
  deleteRow,
  moveColumn,
  moveRow,
} from './edit'
import { structure } from './guard'
import { keepPlace, type PlaceInTable, sayChanged } from './kept'
import { change } from './keys'
import { writeHtml, writeTabs } from './spreadsheet'
import { type Place, rowsOf, showSource, type Table } from './tables'

export interface Action {
  label: ParseKeys
  icon?: LucideIcon
  keys?: string
  isDelete?: boolean
  run(): void
}

type Act = (at: PlaceInTable) => void

/** Runs an action on the cell it was offered for, wherever that is by then. */
function later(view: EditorView, at: PlaceInTable): (act: Act) => () => void {
  const kept = keepPlace(view, at)
  return act => () => {
    const now = kept()
    if (now) act(now)
    else sayChanged()
  }
}

/** The same for a change of rows or columns; the cursor goes to `place`. */
function laterEdit(view: EditorView, at: PlaceInTable) {
  const run = later(view, at)
  return (
    make: (state: EditorState, table: Table) => Change | Change[],
    place: Place,
    said?: ParseKeys
  ) =>
    run(({ table }) => {
      change(view, table, make(view.state, table), place)
      if (said) offerUndo(view, i18n.t(said))
    })
}

export function rowActions(view: EditorView, at: PlaceInTable): Action[] {
  const { table, row, column } = at
  const edit = laterEdit(view, at)
  const actions: Action[] = []
  if (row > 0)
    actions.push({
      label: 'noteTable.rowAbove',
      icon: ArrowUpIcon,
      run: edit((s, t) => addRow(s, t, row), { row, column: 0 }),
    })
  actions.push({
    label: 'noteTable.rowBelow',
    icon: ArrowDownIcon,
    run: edit((s, t) => addRow(s, t, row + 1), { row: row + 1, column: 0 }),
  })
  for (const [to, label, keys] of [
    [row - 1, 'noteTable.rowUp', 'Alt+ArrowUp'],
    [row + 1, 'noteTable.rowDown', 'Alt+ArrowDown'],
  ] as const)
    if (canMoveRow(table, row, to))
      actions.push({
        label,
        keys,
        run: edit((s, t) => moveRow(s, t, row, to), { row: to, column }),
      })
  if (row > 0)
    actions.push({
      label: 'noteTable.deleteRow',
      icon: Trash2Icon,
      isDelete: true,
      run: edit(
        (s, t) => deleteRow(s, t, row),
        { row: Math.min(row, rowsOf(table) - 2), column },
        'noteTable.rowDeleted'
      ),
    })
  return actions
}

export function columnActions(view: EditorView, at: PlaceInTable): Action[] {
  const { table, row, column } = at
  const edit = laterEdit(view, at)
  const actions: Action[] = [
    {
      label: 'noteTable.columnLeft',
      icon: ArrowLeftIcon,
      run: edit((s, t) => addColumn(s, t, column), { row: 0, column }),
    },
    {
      label: 'noteTable.columnRight',
      icon: ArrowRightIcon,
      run: edit((s, t) => addColumn(s, t, column + 1), {
        row: 0,
        column: column + 1,
      }),
    },
  ]
  for (const [to, label, keys] of [
    [column - 1, 'noteTable.moveLeft', 'Alt+Shift+ArrowLeft'],
    [column + 1, 'noteTable.moveRight', 'Alt+Shift+ArrowRight'],
  ] as const)
    if (canMoveColumn(table, column, to))
      actions.push({
        label,
        keys,
        run: edit((s, t) => moveColumn(s, t, column, to), { row, column: to }),
      })
  if (table.align.length > 1)
    actions.push({
      label: 'noteTable.deleteColumn',
      icon: Trash2Icon,
      isDelete: true,
      run: edit(
        (s, t) => deleteColumn(s, t, column),
        { row, column: Math.min(column, table.align.length - 2) },
        'noteTable.columnDeleted'
      ),
    })
  return actions
}

async function copyTable(view: EditorView, table: Table): Promise<void> {
  const values = valuesOf(view.state, wholeTable(table))
  const text = new Blob([writeTabs(values)], { type: 'text/plain' })
  const html = new Blob([writeHtml(values)], { type: 'text/html' })
  try {
    await navigator.clipboard.write([
      new ClipboardItem({ 'text/plain': text, 'text/html': html }),
    ])
    toast(i18n.t('noteTable.copied'))
  } catch {
    toast.error(i18n.t('noteTable.copyFailed'))
  }
}

export function tableActions(view: EditorView, at: PlaceInTable): Action[] {
  const run = later(view, at)
  return [
    {
      label: 'noteTable.asMarkdown',
      icon: CodeIcon,
      run: run(({ table: { from, indent } }) =>
        view.dispatch({
          effects: showSource.of({ pos: from, on: true }),
          selection: { anchor: from + indent },
          scrollIntoView: true,
        })
      ),
    },
    {
      label: 'noteTable.copy',
      icon: CopyIcon,
      run: run(({ table }) => void copyTable(view, table)),
    },
    {
      label: 'noteTable.deleteTable',
      icon: Trash2Icon,
      isDelete: true,
      run: run(({ table: { from, to } }) => {
        const end = Math.min(view.state.doc.length, to + 1)
        view.dispatch({
          changes: { from, to: end },
          selection: { anchor: from },
          annotations: [structure.of(true), isolateHistory.of('full')],
          userEvent: 'delete',
        })
        offerUndo(view, i18n.t('noteTable.tableDeleted'))
      }),
    },
  ]
}

/** An empty table of three by three at the cursor. */
export function addTable(view: EditorView): void {
  if (!isReadyToChange(view) || cursorPlace(view.state)) return
  insertTable(view, [
    ['', '', ''],
    ['', '', ''],
    ['', '', ''],
  ])
}
