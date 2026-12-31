/**
 * What happens around typing in a table: menus left open while another
 * program changes the note, pastes, moving about at the end of a note. Nothing
 * outside the cells that are meant may change, and moving about writes nothing.
 */
import { undo } from '@codemirror/commands'
import { EditorSelection } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOutside } from '../outside'
import { openNote } from '../test-editor'
import { type Action, columnActions, rowActions, tableActions } from './actions'
import { pasteCells } from './clipboard'
import { cursorPlace, goTo } from './cursor'
import { moveColumn } from './edit'
import { rowAt, rowsOf, type Table, tablesOf } from './tables'

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}))
beforeEach(() => vi.mocked(toast).mockClear())
afterEach(() => document.body.replaceChildren())

/** `^` is the cursor. */
function open(text: string) {
  const at = text.indexOf('^')
  const note = openNote('')
  note.view.dispatch({ changes: { from: 0, insert: text.replace('^', '') } })
  note.view.dispatch({ selection: { anchor: Math.max(0, at) } })
  const { view } = note
  const doc = () => view.state.doc.toString()
  const paste = (text: string, html = '') => {
    const event = new Event('paste', { bubbles: true, cancelable: true })
    const getData = (type: string) => (type === 'text/html' ? html : text)
    Object.assign(event, {
      clipboardData: { getData, files: [], types: ['text/plain'] },
    })
    view.contentDOM.dispatchEvent(event)
  }
  const outside = (text: string) =>
    applyOutside(view, { id: 1, from: doc(), text })
  return { ...note, doc, paste, outside }
}

const inFirst = (view: EditorView, row: number, column: number) => {
  const table = tablesOf(view.state)[0]
  if (!table) throw new Error('no table')
  return { table, row, column }
}
const run = (actions: Action[], label: string) => {
  const action = actions.find(a => a.label === `noteTable.${label}`)
  if (!action) throw new Error(`no ${label}`)
  action.run()
}

const ROWS = '| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |\n| 5 | 6 |\n'
const TEXT = `Para one.\n\nPara two.\n\n${ROWS}\nEnd one.\n\nEnd two.\n`

describe('a menu that stays open while the note changes', () => {
  it('acts on the same table further down', () => {
    const { view, outside, doc } = open(TEXT)
    const at = inFirst(view, 2, 0)
    const rows = rowActions(view, at)
    const all = tableActions(view, at)
    const moved = TEXT.replace('one.\n', 'one.\n\nNew A.\n\nNew B.\n')
    outside(moved)
    run(rows, 'deleteRow')
    expect(doc()).toBe(moved.replace('| 3 | 4 |\n', ''))
    undo(view)
    expect(doc()).toBe(moved)
    run(all, 'deleteTable')
    expect(doc()).toBe(moved.replace(ROWS, ''))
  })

  it('does nothing, and says so, when the table is another one', () => {
    const { view, outside, doc } = open(TEXT)
    const at = inFirst(view, 2, 1)
    const actions = [
      ...rowActions(view, at),
      ...columnActions(view, at),
      ...tableActions(view, at),
    ]
    const other = TEXT.replace('| 1 | 2 |\n', '')
    outside(other)
    for (const action of actions) action.run()
    expect(doc()).toBe(other)
    expect(toast).toHaveBeenCalledTimes(actions.length)
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(/changed/))
  })
})

describe('pasting into a cell', () => {
  const pdf = 'A sentence from a PDF\nthat is broken over\r\n\r\nthree lines.\n'
  const at = `Text.\n\n| a | b |\n|---|---|\n| ^ | 2 |\n| 3 | 4 |\n`
  const plain = at.replace('^', '')

  it('joins the lines of a text', () => {
    const { view, paste, doc } = open(at)
    paste(pdf)
    const joined = 'A sentence from a PDF that is broken over three lines.'
    expect(doc()).toBe(at.replace('^', joined))
    undo(view)
    expect(doc()).toBe(plain)
  })

  it('takes the words of a web page, not its blocks', () => {
    const { paste, doc } = open(at)
    paste('Head\nPara x', '<h2>Head</h2><ul><li>Para <b>x</b></li></ul>')
    expect(doc()).toBe(at.replace('^', 'Head Para **x**'))
  })

  it('writes cells over others in one step and says so', () => {
    const { view, paste, doc } = open(at)
    paste('x\ty\nz\tw')
    expect(doc()).toContain('| x | y |\n| z | w |')
    expect(toast).toHaveBeenCalledTimes(1)
    expect(toast).toHaveBeenCalledWith(
      expect.stringMatching(/over/),
      expect.anything()
    )
    undo(view)
    expect(doc()).toBe(plain)
  })
})

describe('pasting into a text', () => {
  it('leaves one line with a tab a text', () => {
    const { view } = open('Here: ^')
    expect(pasteCells(view, 'def f(x):\treturn x')).toBe(false)
    expect(pasteCells(view, 'one\ttwo\nthree')).toBe(false)
    expect(pasteCells(view, 'a\tb\n1\t2')).toBe(true)
    expect(tablesOf(view.state)).toHaveLength(1)
  })
})

describe('at the end of a note', () => {
  const last = 'Text.\n\n| a | b |\n|---|---|\n| 1 | 2^ |'
  const same = last.replace('^', '')

  it.each(['ArrowDown', 'ArrowRight', 'Escape'])(
    'writes nothing with %s until something is typed',
    key => {
      const note = open(last)
      note.press(key)
      expect(note.doc()).toBe(same)
      expect(cursorPlace(note.view.state)).toBeNull()
      note.press('ArrowDown')
      note.press('ArrowUp')
      expect(cursorPlace(note.view.state)).not.toBeNull()
      note.press('ArrowDown')
      note.press('ArrowRight')
      note.press('Backspace')
      expect(note.doc()).toBe(same)
      for (let i = 0; i < 3; i++) note.press('ArrowDown')
      note.type('x')
      expect(note.doc()).toBe(`${same}\n\nx`)
      note.type('y')
      expect(note.doc()).toBe(`${same}\n\nxy`)
      note.undo()
      expect(note.doc()).toBe(same)
    }
  )

  it('pastes and makes a table there, too', () => {
    const text = open(last)
    text.press('ArrowDown')
    text.paste('one\ttwo\n1\t2')
    expect(tablesOf(text.view.state)).toHaveLength(2)
    expect(text.doc().startsWith(`${same}\n\n| one`)).toBe(true)
  })
})

it('writes a head for a column that has none', () => {
  const { view, type, doc } = open('| a | b |\n|---|---|\n| 1 | 2 | 3 |\n')
  const { table } = inFirst(view, 0, 2)
  goTo(view, table, { row: 0, column: 2 })
  view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'c' }))
  type('c')
  expect(doc()).toBe('| a | b | c |\n|---|---|---|\n| 1 | 2 | 3 |\n')
  expect(tablesOf(view.state)[0]?.align).toHaveLength(3)
  undo(view)
  expect(doc()).toBe('| a | b |\n|---|---|\n| 1 | 2 | 3 |\n')
})

it('shows a line break in a cell as one', () => {
  const { view } = open('x^\n\n| a | b |\n|---|---|\n| 1<br>2 | `<br>` |\n')
  const cells = view.contentDOM.querySelectorAll('.note-cell')
  expect(cells[2]?.querySelector('br')).not.toBeNull()
  expect(cells[2]?.textContent).toBe('12')
  expect(cells[3]?.textContent).toBe('<br>')
})

describe('keys that change nothing', () => {
  it('Alt with a letter in a cell that is not there', () => {
    const text = '| a | b |\n|---|---|\n| 1 |\n'
    const { view, doc } = open(text)
    goTo(view, inFirst(view, 0, 0).table, { row: 1, column: 1 })
    const init = { key: 't', altKey: true }
    view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', init))
    expect(doc()).toBe(text)
  })

  it('Shift+Enter over several cells', () => {
    const { view, press, doc } = open(TEXT)
    const [from, to] = [TEXT.indexOf('1 |'), TEXT.indexOf('6 |') + 1]
    view.dispatch({ selection: EditorSelection.range(from, to) })
    press('Enter', true)
    expect(doc()).toBe(TEXT)
  })
})

it.each(['# x', '> x', '- x', '1. x'])(
  'keeps a table without outer bars when %s comes first',
  cell => {
    const { view } = open(`a|b\n:-|-\n1|${cell}\n`)
    const { table } = inFirst(view, 0, 1)
    view.dispatch({ changes: moveColumn(view.state, table, 1, 0) })
    const now = tablesOf(view.state)[0]
    expect(now && rowsOf(now)).toBe(2)
    expect(now && rowAt(view.state, now, 1).cells).toHaveLength(2)
  }
)

// ---------------------------------------------------------------------------
// Many things in a row

const NOTE = `# A note\n\n| a | b |\n|---|---|\n| 1 | 2 |\n| 3 |\n\nText\n\nc|d|e\n-|-:|-\n5|6|# x\n\nmore\n\n| last | n |\n|------|---|\n| z    | 9 |`

function dice(seed: number) {
  let state = seed
  return (below: number) => {
    state = (state * 1103515245 + 12345) % 2147483648
    return Math.floor((state / 2147483648) * below)
  }
}

/** The note without its tables, and every table as its cells. */
function read(view: EditorView) {
  const { state } = view
  const list = tablesOf(state)
  let rest = ''
  let at = 0
  for (const { from, to } of list) {
    rest += `${state.sliceDoc(at, from)}<table>`
    at = to
  }
  rest += state.sliceDoc(at)
  const grid = (table: Table) =>
    Array.from({ length: rowsOf(table) }, (_, row) =>
      rowAt(state, table, row).cells.map(({ from, to }) =>
        state.sliceDoc(from, to).trim()
      )
    )
  return { rest, grids: list.map(grid) }
}
const full = (grid: string[][]) =>
  grid.map(row => Array.from({ length: 9 }, (_, i) => row[i] ?? ''))

const PASTES: [string, string][] = [
  ['one\ntwo\n\nthree', ''],
  ['x\ty\nz\tw', ''],
  ['p\tq', ''],
  ['a|b', ''],
  ['H\nI', '<h1>H</h1><p>I</p>'],
  ['7', '<table><tr><td>7</td></tr></table>'],
  ['7\n8', '<table><tr><td>7</td></tr><tr><td>8</td></tr></table>'],
]
const KEYS = [
  'ArrowDown',
  'ArrowDown',
  'ArrowRight',
  'ArrowUp',
  'ArrowLeft',
  'Escape',
  'Home',
  'End',
]

describe('random edits around tables', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('change only what is meant (%i)', seed => {
    const roll = dice(seed * 31)
    const { view, press, paste, outside, doc } = open(NOTE)
    for (let step = 0; step < 60; step++) {
      const list = tablesOf(view.state)
      const index = roll(list.length)
      const table = list[index]
      if (!table) throw new Error(`a table is gone in step ${step}`)
      const row = roll(rowsOf(table))
      const { cells } = rowAt(view.state, table, row)
      const column = roll(Math.max(1, cells.length))
      goTo(view, table, { row, column })
      const before = read(view)
      const text = doc()
      const why = `step ${step}: ${text}`
      const kind = roll(3)
      if (kind === 0) {
        for (let i = 2 + roll(12); i > 0; i--)
          press(KEYS[roll(KEYS.length)] ?? '')
        expect(doc(), why).toBe(text)
      } else if (kind === 1) {
        const at = { table, row, column }
        const actions = [
          ...rowActions(view, at),
          ...columnActions(view, at),
          ...tableActions(view, at).filter(a => a.isDelete),
        ]
        const action = actions[roll(actions.length)]
        const lines = text.split('\n')
        const isIn = roll(3) === 0 // the change is in the table
        const line = isIn ? table.first + 1 : roll(2) ? 1 : 2
        lines.splice(line, isIn ? 1 : 0, isIn ? '| new | row |' : 'New')
        if (isIn) lines.splice(line, 0, text.split('\n')[line] ?? '')
        outside(lines.join('\n'))
        const now = read(view)
        const there = doc()
        action?.run()
        if (isIn) expect(doc(), why).toBe(there)
        else {
          const after = read(view)
          const isGone = action?.label === 'noteTable.deleteTable'
          if (!isGone) expect(after.rest, why).toBe(now.rest)
          const others = now.grids.filter((_, i) => i !== index)
          expect(
            after.grids.filter((_, i) => isGone || i !== index),
            why
          ).toEqual(others)
          undo(view)
          expect(doc(), why).toBe(there)
        }
        outside(text)
        expect(doc()).toBe(text)
      } else {
        const [plain, html] = PASTES[roll(PASTES.length)] ?? ['', '']
        const isGrid = plain.includes('\t') || html.includes('<table')
        paste(plain, html)
        const after = read(view)
        const wide = isGrid
          ? Math.max(...plain.split('\n').map(l => l.split('\t').length))
          : 1
        const high = isGrid ? plain.split('\n').length : 1
        expect(after.rest, why).toBe(before.rest)
        after.grids.forEach((grid, i) => {
          const old = full(before.grids[i] ?? [])
          full(grid).forEach((cells, r) =>
            cells.forEach((cell, c) => {
              const isMeant =
                i === index &&
                r >= row &&
                r < row + high &&
                c >= column &&
                c < column + wide
              if (!isMeant) expect(cell, why).toBe(old[r]?.[c] ?? '')
            })
          )
        })
        undo(view)
        expect(doc(), why).toBe(text)
      }
    }
  })
})
