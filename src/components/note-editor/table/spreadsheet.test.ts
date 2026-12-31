import { afterEach, describe, expect, it, vi } from 'vitest'
import { openNote } from '../test-editor'
import { pasteCells } from './clipboard'
import {
  alignOf,
  readCells,
  readTabs,
  writeHtml,
  writeTabs,
} from './spreadsheet'

vi.mock('sonner', () => ({ toast: vi.fn() }))
afterEach(() => document.body.replaceChildren())

/** As Excel writes it. */
const excel = (rows: string) =>
  `<html><head><style>.x{}</style></head><body><!--StartFragment--><table>${rows}</table><!--EndFragment--></body></html>`

describe('what a spreadsheet copies', () => {
  it('reads tabs, quotes and lines in a cell', () => {
    expect(readTabs('a\tb\r\n"x\ny"\t"say ""hi"""\r\n')).toEqual([
      ['a', 'b'],
      ['x\ny', 'say "hi"'],
    ])
    expect(readTabs('5" disk\t"open')).toEqual([['5" disk', '"open']])
  })

  it('takes links and bold from the HTML of the same cells', () => {
    const html = excel(
      '<tr><td><b>a</b></td><td><a href="https://a.b">x|y</a></td></tr><tr><td align=right>-5</td><td>1. one</td></tr>'
    )
    expect(readCells('a\tx|y\n-5\t1. one\n', html)).toEqual([
      ['**a**', '[x\\|y](https://a.b)'],
      ['-5', '1. one'],
    ])
  })

  it('spreads a cell over several columns', () => {
    const html = excel(
      '<tr><td colspan=2>a</td><td rowspan=2>b</td></tr><tr><td>1</td><td>2</td></tr>'
    )
    expect(readCells('', html)).toEqual([
      ['a', '', 'b'],
      ['1', '2', ''],
    ])
  })

  it('leaves code and pages alone', () => {
    expect(readCells('if x:\n\treturn 1\n', '')).toBeNull()
    expect(readCells('\ta\tb\n\tc\td', '')).toBeNull()
    expect(readCells('a\tb', '<div><span>a</span></div>')).toBeNull()
    const page = '<p>Text</p><table><tr><td>a</td></tr></table>'
    expect(readCells('Text\na', page)).toBeNull()
  })

  it('sets numbers to the end', () => {
    expect(
      alignOf([
        ['n', 'x', 'none'],
        ['1.5', 'a', ''],
        ['-20 %', '3', ''],
      ])
    ).toEqual(['end', 'none', 'none'])
  })
})

it('writes cells that a spreadsheet and we can read', () => {
  const values = [
    ['a \\| b', '**x**<br>y'],
    ['$x_i$', '[[Note]]'],
  ]
  const text = writeTabs(values)
  expect(text).toBe('a | b\t"**x**\ny"\n$x_i$\t[[Note]]')
  const html = writeHtml(values)
  expect(html).toContain('<strong>x</strong><br>y')
  expect(html).toContain('$x_i$')
  expect(readCells(text, html)).toEqual(values)
})

describe('pasting', () => {
  const pasted = (text: string, cells: string) => {
    const note = openNote('')
    const at = text.indexOf('^')
    note.view.dispatch({
      changes: { from: 0, insert: text.replace('^', '') },
      selection: { anchor: at },
    })
    expect(pasteCells(note.view, cells)).toBe(true)
    return note.view.state.doc.toString()
  }

  it('grows a table as far as the cells reach', () => {
    expect(
      pasted('| a | b |\n|---|---|\n| 1 | ^2 |\n\nend', 'x\t3\ny\t4\n')
    ).toBe('| a | b |  |\n|---|---|--:|\n| 1 | x | 3 |\n|   | y | 4 |\n\nend')
  })

  it('makes a table on lines of its own', () => {
    const table = '| a | n |\n| --- | --: |\n| x | 1 |'
    expect(pasted('text^\nmore', 'a\tn\nx\t1')).toBe(`text\n\n${table}\n\nmore`)
    expect(pasted('text\n\n^', 'a\tn\nx\t1')).toBe(`text\n\n${table}`)
    expect(pasted('- item^', 'a\tn\nx\t1')).toBe(
      `- item\n\n  ${table.replaceAll('\n', '\n  ')}`
    )
    expect(pasted('> ^', 'a\tn\nx\t1')).toBe(
      `> ${table.replaceAll('\n', '\n> ')}`
    )
  })
})
