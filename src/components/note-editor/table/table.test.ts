/** Typing in cells, and what the text is after it, character by character. */
import { undo } from '@codemirror/commands'
import { ensureSyntaxTree } from '@codemirror/language'
import { EditorSelection } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { afterEach, describe, expect, it } from 'vitest'
import { applyOutside } from '../outside'
import { openNote } from '../test-editor'
import { clearSelected } from './keys'
import { cursorPlace, goTo } from './cursor'
import {
  addColumn,
  addRow,
  deleteColumn,
  deleteRow,
  moveColumn,
  moveRow,
  setAlign,
} from './edit'
import { change } from './keys'
import { forCell, isEscaped } from './rows'
import { rowAt, rowsOf, tableAt, tablesOf } from './tables'

afterEach(() => document.body.replaceChildren())

/** `^` is the cursor here, as `|` is a bar. */
function open(text: string) {
  const at = text.indexOf('^')
  const note = openNote('')
  note.view.dispatch({
    changes: { from: 0, insert: text.replace('^', '') },
  })
  note.view.focus()
  note.view.dispatch({ selection: { anchor: Math.max(0, at) } })
  const read = () => {
    const { head } = note.view.state.selection.main
    const doc = note.view.state.doc.toString()
    return `${doc.slice(0, head)}^${doc.slice(head)}`
  }
  return { ...note, read }
}

/** With the cursor left in the |---| line, as after typing it. */
async function typed(text: string) {
  const note = open(text)
  await Promise.resolve() // the editor hears of the focus
  note.view.dispatch({ selection: { anchor: text.indexOf('^') } })
  return note
}

const HEAD = 'a\n\n| a | b |\n|---|---|\n'

describe('typing in a cell', () => {
  it('writes only there', () => {
    const note = open(`${HEAD}| 1^ | 2 |\n\nend`)
    note.type('0|')
    expect(note.read()).toBe(`${HEAD}| 10\\|^ | 2 |\n\nend`)
  })

  it('takes a space as the beginning of another word', () => {
    const note = open(`${HEAD}| one^ | 2 |`)
    note.type(' ')
    expect(note.read()).toBe(`${HEAD}| one ^ | 2 |`)
    note.type('two')
    expect(note.read()).toBe(`${HEAD}| one two^ | 2 |`)
    note.type(' ')
    note.press('Backspace')
    note.type('!')
    expect(note.read()).toBe(`${HEAD}| one two!^ | 2 |`)
    note.type(' ')
    note.press('Tab')
    note.type(' 3 ')
    expect(note.read()).toBe(`${HEAD}| one two!  | 2 3 ^ |`)
  })

  it('does not double a backslash that is there', () => {
    const note = open(`${HEAD}| $\\^$ | 2 |`)
    note.type('|')
    expect(note.read()).toBe(`${HEAD}| $\\|^$ | 2 |`)
  })

  it('leaves the bars where they are while there is room', async () => {
    const aligned = '| name   | n  |\n| ------ | -: |\n'
    const note = open(`${aligned}| ab^     |  7 |`)
    note.type('cd')
    expect(note.read()).toBe(`${aligned}| abcd^   |  7 |`)
    note.press('Tab')
    note.type('5')
    await Promise.resolve()
    expect(note.read()).toBe(`${aligned}| abcd   | 75^ |`)
    note.type('0')
    await Promise.resolve()
    expect(note.read()).toBe(`${aligned}| abcd   | 750^ |`)
    note.press('Tab', true)
    for (let i = 0; i < 3; i++) note.press('Backspace')
    expect(note.read()).toBe(`${aligned}| a^      | 750 |`)
  })

  it('takes the spaces before a number back with it', async () => {
    const aligned = '| n     |\n| ----: |\n'
    const note = open(`${aligned}|     7^ |`)
    note.type('5')
    await Promise.resolve()
    expect(note.read()).toBe(`${aligned}|    75^ |`)
    note.undo()
    expect(note.read()).toBe(`${aligned}|     7^ |`)
  })

  it('takes back what was typed in one go in one step', async () => {
    const text = '| n     | m |\n| ----: | - |\n|     7 | 1 |'
    const note = open(text.replace('7', '7^'))
    for (const sign of '512') {
      note.type(sign)
      await Promise.resolve()
    }
    expect(note.read()).toBe(text.replace('    7', ' 7512^'))
    note.undo()
    expect(note.view.state.doc.toString()).toBe(text)
  })

  it('completes a formula in a column of numbers', async () => {
    const note = open(
      '| n              |\n| -------------: |\n|              ^  |'
    )
    note.type('$x_ij')
    await Promise.resolve()
    expect(note.read()).toBe(
      '| n              |\n| -------------: |\n|       $x_{ij}^$ |'
    )
  })

  it('counts a Chinese sign as two columns', () => {
    const aligned = '| name   | n  |\n| ------ | -- |\n'
    const note = open(`${aligned}| ^       | 7  |`)
    note.type('拍卖')
    expect(note.read()).toBe(`${aligned}| 拍卖^   | 7  |`)
  })

  it('keeps an empty cell at the edge a cell', () => {
    const note = open('a|b\n-|-\n1^|2')
    note.press('Backspace')
    expect(note.read()).toBe('a|b\n-|-\n| ^ |2')
    const last = open('a|b\n-|-\n1|2^')
    last.press('Backspace')
    expect(last.read()).toBe('a|b\n-|-\n1|^ |')
  })

  it('does not make a list of a row', () => {
    const note = open('a|b\n-|-\n^x|2')
    note.type('- ')
    expect(note.read()).toBe('a|b\n-|-\n| - ^x|2')
  })

  it('deletes a backslash before a bar as the sign it is', () => {
    const note = open(`${HEAD}| a\\\\^\\| | 2 |`)
    note.press('Backspace')
    expect(note.read()).toBe(`${HEAD}| a^\\| | 2 |`)
    note.type('\\')
    expect(note.read()).toBe(`${HEAD}| a\\\\^\\| | 2 |`)
  })

  it('deletes nothing at the edge', () => {
    const note = open(`${HEAD}| 1 | ^2 |`)
    note.press('Backspace')
    note.press('End')
    note.press('Delete')
    expect(note.read()).toBe(`${HEAD}| 1 | 2^ |`)
  })

  it('writes a cell that was not there', () => {
    const note = open(`${HEAD}| 1^ |`)
    note.press('Tab')
    note.press('End')
    note.press('Home')
    expect(note.read()).toBe(`${HEAD}| 1 |^`)
    note.view.contentDOM.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'x' })
    )
    note.type('x')
    expect(note.read()).toBe(`${HEAD}| 1 | x^ |`)
  })

  it('stays out of the table below it', () => {
    const note = open(`${HEAD}| 1 | 2 |\n^`)
    note.type('x')
    expect(note.read()).toBe(`${HEAD}| 1 | 2 |\n\nx^`)
  })
})

describe('keys', () => {
  it('goes through the cells and makes a row', () => {
    const note = open(`${HEAD}| 1 | 2^ |\n`)
    note.press('Tab')
    expect(note.read()).toBe(`${HEAD}| 1 | 2 |\n| ^  |   |\n`)
    note.press('Tab', true)
    expect(note.read()).toBe(`${HEAD}| 1 | 2^ |\n|   |   |\n`)
    note.press('Enter')
    note.press('Enter')
    expect(note.read()).toBe(`${HEAD}| 1 | 2 |\n^`)
  })

  it('begins the first row under a typed head', async () => {
    const note = await typed('| a | b |\n|---|---|^')
    note.press('Enter')
    expect(note.read()).toBe('| a | b |\n|---|---|\n| ^  |   |')
  })

  it('goes from one table into the text and back', () => {
    const note = open(`${HEAD}| 1 | ^2 |\n\nend`)
    note.press('ArrowRight')
    note.press('ArrowRight')
    expect(note.read()).toBe(`${HEAD}| 1 | 2 |\n^\nend`)
    note.press('Backspace')
    expect(note.read()).toBe(`${HEAD}| 1 | 2^ |\n\nend`)
  })

  it('keeps the marks of a quote in a new row', async () => {
    const note = open('> | a | b |\n> |---|---|\n> | 1 | 2^ |')
    note.press('Tab')
    expect(note.read()).toBe(
      '> | a | b |\n> |---|---|\n> | 1 | 2 |\n> | ^  |   |'
    )
    const list = await typed('- | a | b |\n  |---|---|^')
    list.press('Enter')
    expect(list.read()).toBe('- | a | b |\n  |---|---|\n  | ^  |   |')
  })
})

it('empties selected cells and keeps the table', () => {
  const note = open(`${HEAD}| 1 | 2 |\n| 3 | 4 |\n\nend`)
  const from = note.view.state.doc.toString().indexOf('2 |')
  const to = note.view.state.doc.toString().indexOf('4 |')
  note.view.dispatch({ selection: EditorSelection.range(from, to + 1) })
  clearSelected(note.view)
  expect(note.view.state.doc.toString()).toBe(
    `${HEAD}| 1 |   |\n| 3 |   |\n\nend`
  )
})

it('only takes the words of a selection from the text into a table', () => {
  const note = open(`one two\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\nend`)
  const doc = note.view.state.doc.toString()
  note.view.dispatch({
    selection: EditorSelection.range(4, doc.indexOf('b |')),
  })
  note.press('Backspace')
  expect(note.view.state.doc.toString()).toBe(
    `one \n\n|   | b |\n|---|---|\n| 1 | 2 |\n\nend`
  )
})

it('takes a change from outside in the same table', () => {
  const text = `${HEAD}| 1 | 2 |\n`
  const note = open(`${HEAD}| 1^ | 2 |\n`)
  note.type('0')
  const outside = `${HEAD}| 1 | two |\n| 3 | 4 |\n`
  applyOutside(note.view, { id: 1, from: text, text: outside })
  note.type('!')
  expect(note.read()).toBe(`${HEAD}| 10!^ | two |\n| 3 | 4 |\n`)
  undo(note.view)
  expect(note.view.state.doc.toString()).toBe(outside)
})

// ---------------------------------------------------------------------------
// Many edits, none of them foreseen

const NOTE = `# A note

Text | with a bar.

| Method      | Messages | Success, % |
| ----------- | -------: | ---------- |
| Auction     |        8 | 72.0       |
| 拍卖 \\| x   |          | $a \\| b$   |
| short |
| a | b | c | too many |

a|b
-|:-:
1|2
\`c \\| d\`|
3

- one
- | in | list |
  |----|------|
  | **x** ||
  | [[Note]] | y |

> | q | r |
> |---|---|
> | 1 | 2 |

The end.
`

/** The same numbers every time. */
function dice(seed: number) {
  let state = seed
  return (below: number) => {
    state = (state * 1103515245 + 12345) % 2147483648
    return Math.floor((state / 2147483648) * below)
  }
}

/** What the parser makes of the note: the cells of every table. */
function parsed(view: EditorView): string[][][] {
  const { state } = view
  const all: string[][][] = []
  ensureSyntaxTree(state, state.doc.length, 5000)?.iterate({
    enter: ({ name, node }) => {
      if (name !== 'Table') return
      const rows = [
        ...node.getChildren('TableHeader'),
        ...node.getChildren('TableRow'),
      ]
      all.push(
        rows.map(row =>
          row
            .getChildren('TableCell')
            .map(({ from, to }) => state.sliceDoc(from, to))
        )
      )
    },
  })
  return all
}

/** The same from this folder, without the cells that are empty. */
const read = (view: EditorView): string[][][] =>
  tablesOf(view.state).map(table =>
    Array.from({ length: rowsOf(table) }, (_, row) =>
      rowAt(view.state, table, row)
        .cells.map(({ from, to }) => view.state.sliceDoc(from, to))
        .filter(text => text !== '')
    )
  )

const PIECES = [...'ab7 |\\$*`_-#>[]中文。<', '- ', '1. ', '**', '[[', '# ']

describe('random edits', () => {
  it.each([1, 2, 3, 4, 5, 6])('change only the cell typed in (%i)', seed => {
    const roll = dice(seed)
    const note = open(NOTE)
    const { view } = note
    for (let step = 0; step < 120; step++) {
      const list = tablesOf(view.state)
      const table = list[roll(list.length)]
      if (!table) throw new Error('a table is gone')
      const row = roll(rowsOf(table))
      const { cells } = rowAt(view.state, table, row)
      if (cells.length === 0) continue
      const column = roll(cells.length)
      // Not between a bar and its backslash, where no key leads.
      const cell = cells[column]
      let into = roll(12)
      if (view.state.sliceDoc(cell?.from, cell?.to)[into] === '|') into--
      goTo(view, table, { row, column }, into)
      const at = cursorPlace(view.state)
      const before = view.state.doc.toString()
      const old = view.state.sliceDoc(at?.cell?.from, at?.cell?.to)
      const offset = view.state.selection.main.head - (at?.cell?.from ?? 0)
      let left = old.slice(0, offset)
      const right = old.slice(offset)
      const isWord = roll(3) > 0
      if (isWord)
        for (let i = roll(4); i >= 0; i--) {
          const piece = PIECES[roll(PIECES.length)] ?? ''
          // As pasted: what a key does in a formula is not the matter here.
          const { head } = view.state.selection.main
          view.dispatch({
            changes: { from: head, insert: piece },
            selection: { anchor: head + piece.length },
            userEvent: 'input.type',
          })
          left += forCell(piece, left)
          if (right.startsWith('\\|') && isEscaped(left, left.length))
            left += '\\'
        }
      else
        for (let i = roll(5); i > 0; i--) {
          note.press('Backspace')
          left = left.endsWith('\\|') ? left.slice(0, -2) : left.slice(0, -1)
          // Before a bar a backslash that is a sign has another before it.
          const isHalf = right.startsWith('\\|') && isEscaped(left, left.length)
          if (isHalf) left = left.slice(0, -1)
        }

      // Its own text, as it was meant.
      const now = tablesOf(view.state)[list.indexOf(table)]
      const place = now && rowAt(view.state, now, row).cells[column]
      if (!now || !place)
        throw new Error(
          `the cell is gone in step ${step}: ${JSON.stringify([left, right, view.state.doc.lineAt(cell?.from ?? 0).text])}`
        )
      const said = view.state.sliceDoc(place.from, place.to)
      expect(said.trim(), `step ${step}`).toBe((left + right).trim())
      // Everything else, character by character.
      const lines = before.split('\n')
      const after = view.state.doc.toString().split('\n')
      const line = now.first + (row === 0 ? 0 : row + 1) - 1
      expect(after.length).toBe(lines.length)
      expect(after.filter((_, i) => i !== line)).toEqual(
        lines.filter((_, i) => i !== line)
      )
      const others = rowAt(view.state, now, row).cells.filter(
        (_, i) => i !== column
      )
      expect(
        others.map(({ start, end }) => view.state.sliceDoc(start, end))
      ).toEqual(
        cells
          .filter((_, i) => i !== column)
          .map(({ start, end }) => before.slice(start, end))
      )
      // The parser sees the same cells.
      expect(read(view)).toEqual(parsed(view))
    }
    while (undo(view));
    expect(view.state.doc.toString()).toBe('')
  })

  it.each([1, 2, 3, 4])('of rows and columns keep all others (%i)', seed => {
    const roll = dice(seed * 77)
    const { view } = open(NOTE)
    for (let step = 0; step < 80; step++) {
      const list = tablesOf(view.state)
      const index = roll(list.length)
      const table = list[index]
      if (!table) throw new Error('a table is gone')
      const columns = table.align.length
      const [row, column] = [roll(rowsOf(table)), roll(columns)]
      const to = { row: roll(rowsOf(table)), column: roll(columns) }
      // Every cell, those that are not written as empty ones.
      const grid = (at: number) => {
        const t = tablesOf(view.state)[at]
        if (!t) throw new Error(`table ${at} is gone in step ${step}`)
        return Array.from({ length: rowsOf(t) }, (_, r) => {
          const { cells } = rowAt(view.state, t, r)
          return Array.from({ length: Math.max(t.columns, 5) }, (_, c) => {
            const cell = cells[c]
            return cell ? view.state.sliceDoc(cell.from, cell.to).trim() : ''
          })
        })
      }
      const want = grid(index)
      const before = view.state.doc.toString()
      const { state } = view
      const place = { row: 0, column: 0 }
      const kind = roll(7)
      const move = <T>(items: T[], a: number, b: number) =>
        items.splice(b, 0, ...items.splice(a, 1))
      if (kind === 0) {
        change(view, table, addRow(state, table, row + 1), place)
        want.splice(row + 1, 0, [])
      } else if (kind === 1 && row > 0) {
        change(view, table, deleteRow(state, table, row), place)
        want.splice(row, 1)
      } else if (kind === 2 && row > 0 && to.row > 0) {
        change(view, table, moveRow(state, table, row, to.row), place)
        move(want, row, to.row)
      } else if (kind === 3) {
        change(view, table, addColumn(state, table, column), place)
        for (const cells of want) cells.splice(column, 0, '')
      } else if (kind === 4 && columns > 1) {
        change(view, table, deleteColumn(state, table, column), place)
        for (const cells of want) cells.splice(column, 1)
      } else if (kind === 5) {
        const changes = moveColumn(state, table, column, to.column)
        change(view, table, changes, place)
        for (const cells of want) move(cells, column, to.column)
      } else if (kind === 6) {
        change(view, table, setAlign(state, table, column, 'end'), place)
      }
      const width = Math.max(...want.map(cells => cells.length))
      const even = (rows: string[][]) =>
        rows.map(cells =>
          Array.from({ length: width + 3 }, (_, i) => cells[i] ?? '')
        )
      expect(even(grid(index)), `step ${step} kind ${kind}`).toEqual(even(want))
      const now = tableAt(view.state, table.from)
      expect(view.state.sliceDoc(0, table.from)).toBe(
        before.slice(0, table.from)
      )
      expect(view.state.sliceDoc(now?.to)).toBe(before.slice(table.to))
      expect(read(view)).toEqual(parsed(view))
    }
  })
})
