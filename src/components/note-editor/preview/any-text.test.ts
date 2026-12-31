/** Whatever is written in a note, it can be opened and gone on with. */
import { deleteCharBackward } from '@codemirror/commands'
import { ensureSyntaxTree } from '@codemirror/language'
import { expect, it, vi, beforeEach } from 'vitest'
import { openNote } from '../test-editor'

// Keys of papers are told to the database, and there is none.
beforeEach(() => void vi.spyOn(console, 'warn').mockReturnValue(undefined))

const open = (text: string) => {
  const note = openNote(`|${text}`)
  ensureSyntaxTree(note.view.state, text.length, 5000)
  note.view.dispatch({ selection: { anchor: 0 } })
  return note
}

it.each([
  'It costs $5 or \\\nmaybe US$ if you ask.',
  'so $a \\\nb$ and',
  'so $$a \\\nb$$ and',
  'so \\(a \\\nb\\) and \\[ \\alpha \\\n\\]',
  '[a](b\n"c") and ![a](b\n"c")',
  '[[a \\\nb]] and [@a \\\n@b] and ^[a \\\nb]',
  '==a \\\nb== **a \\\nb** `a \\\nb` ~~a \\\nb~~',
  '<https://a.b/\\\nc> \\eqref{a \\\nb}',
])('opens %j', text => {
  const { view } = open(text)
  expect(view.state.doc.toString()).toBe(text)
  view.dispatch({ changes: { from: view.state.doc.length, insert: ' x' } })
  expect(view.state.doc.toString()).toBe(`${text} x`)
})

it('shows all of a link whose address goes on in the next line', () => {
  const { view } = open('see\n\n[a](b\n"c") and [d](e)')
  expect(view.contentDOM.textContent).toContain('[a](b')
  expect(view.contentDOM.textContent).toContain('"c") and d')
})

const PARTS = [
  ...['$', '$$', '\\(', '\\)', '\\[', '\\]', '\\', '\\\n', '\n', '\n\n', ' '],
  ...[
    '[',
    ']',
    '(',
    ')',
    '](',
    '[[',
    ']]',
    '![',
    '![[',
    '|',
    '"',
    "'",
    '<',
    '>',
  ],
  ...[
    '@a',
    '[@a',
    '; @b',
    ', p. 4',
    '[^1]',
    '[^1]: ',
    '^[',
    '^',
    '_',
    '*',
    '**',
  ],
  ...['==', '~~', '~', '`', '``', '```\n', '\n```', '\n> ', '\n- ', '\n1. '],
  ...[
    '- [ ] ',
    '\n# ',
    '\n    ',
    '\t',
    '\n| a | b |\n| - | - |\n| ',
    '<br>',
    '---\n',
  ],
  ...[
    'a',
    'b c',
    '5',
    '\\alpha',
    '\\a',
    '{',
    '}',
    '%',
    '&',
    '\\\\',
    '#',
    ':',
    '.',
  ],
  ...['\\eqref{', '\\ref{x}', '\\begin{align}', '\\end{align}', '\\label{x}'],
  ...[
    '\\newcommand{\\a}{x}',
    '{#eq:x}',
    'https://a.b/c',
    '<https://a.b>',
    '词',
  ],
  '\n```mermaid\nflowchart LR\n',
]

it('never throws, opened or typed', () => {
  for (let seed = 1; seed <= 400; seed++) {
    let state = (seed * 2654435761) >>> 0 || 1
    const roll = (sides: number) => {
      state ^= state << 13
      state ^= state >>> 17
      state ^= state << 5
      state >>>= 0
      return state % sides
    }
    const text = Array.from(
      { length: 2 + roll(14) },
      () => PARTS[roll(PARTS.length)]
    ).join('')
    const label = `${seed}: ${JSON.stringify(text)}`
    expect(() => {
      const note = open(text)
      note.view.focus()
      for (let i = 0; i < 6; i++) {
        const { length } = note.view.state.doc
        note.view.dispatch({ selection: { anchor: roll(length + 1) } })
        note.type(PARTS[roll(PARTS.length)]?.replaceAll('\n', '') ?? '')
        if (roll(2) === 0) {
          note.type('\\')
          note.press('Enter')
        }
        if (roll(3) === 0) deleteCharBackward(note.view)
      }
      note.view.destroy()
    }, label).not.toThrow()
  }
}, 120_000)
