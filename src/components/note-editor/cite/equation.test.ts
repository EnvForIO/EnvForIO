/** "Add a numbered equation": wherever the cursor is, it gets a number. */
import { expect, it } from 'vitest'
import { equationsOf } from '../math/numbers'
import { openNote } from '../test-editor'
import { addEquation } from './change'

/** `^` is the cursor here, as `|` is the bar of a table. */
const CASES: [string, string, string][] = [
  ['an empty note', '^', '$$\n^\n$$ {#eq:1}'],
  ['a line', 'One^', 'One\n\n$$\n^\n$$ {#eq:1}'],
  ['a line below another', 'One\n^', 'One\n\n$$\n^\n$$ {#eq:1}'],
  [
    'a cell',
    '| a | b |\n| --- | --- |\n| 1^ | 2 |\n\nend',
    '| a | b |\n| --- | --- |\n| 1 | 2 |\n\n$$\n^\n$$ {#eq:1}\n\nend',
  ],
  [
    'the head of a table at the end',
    '| a^ | b |\n| --- | --- |\n| 1 | 2 |',
    '| a | b |\n| --- | --- |\n| 1 | 2 |\n\n$$\n^\n$$ {#eq:1}',
  ],
  [
    'the empty line right below a table',
    '| a | b |\n| --- | --- |\n^',
    '| a | b |\n| --- | --- |\n\n$$\n^\n$$ {#eq:1}',
  ],
  ['an item', '- one^\n- two', '- one\n\n  $$\n  ^\n  $$ {#eq:1}\n\n- two'],
  ['an empty item', '1. ^\n', '1. $$\n   ^\n   $$ {#eq:1}\n'],
  [
    'an item in an item',
    '1. one\n   - [ ] two^',
    '1. one\n   - [ ] two\n\n     $$\n     ^\n     $$ {#eq:1}',
  ],
  ['a quote', '> one^\n> two', '> one\n>\n> $$\n> ^\n> $$ {#eq:1}\n>\n> two'],
  ['a heading', '# One^\n\ntext', '# One\n\n$$\n^\n$$ {#eq:1}\n\ntext'],
  [
    'a table in a quote',
    '> | a |\n> | --- |\n> | 1^ |',
    '> | a |\n> | --- |\n> | 1 |\n>\n> $$\n> ^\n> $$ {#eq:1}',
  ],
  [
    'code',
    '```\na^\nb\n```\nend',
    '```\na\nb\n```\n\n$$\n^\n$$ {#eq:1}\n\nend',
  ],
  [
    'another formula',
    '$$\nx^\n$$ {#eq:a}',
    '$$\nx\n$$ {#eq:a}\n\n$$\n^\n$$ {#eq:2}',
  ],
  [
    'a footnote',
    'a[^1]\n\n[^1]: one^^\n\n    more\n\nend'.replace('^^', '§'),
    'a[^1]\n\n[^1]: one\n\n    more\n\n$$\n§\n$$ {#eq:1}\n\nend',
  ],
]

it.each(CASES)('stands on its own in %s', (_, text, after) => {
  const sign = text.includes('§') ? '§' : '^'
  const at = text.indexOf(sign)
  const { view, undo } = openNote('')
  const plain = text.replace(sign, '')
  view.dispatch({ changes: { from: 0, insert: plain } })
  view.focus()
  view.dispatch({ selection: { anchor: at } })
  addEquation(view)
  const { head } = view.state.selection.main
  const doc = view.state.doc.toString()
  expect(`${doc.slice(0, head)}${sign}${doc.slice(head)}`).toBe(after)
  const label = after.includes('{#eq:2}') ? 'eq:2' : 'eq:1'
  expect(equationsOf(view.state).has(label)).toBe(true)
  undo()
  expect(view.state.doc.toString()).toBe(plain)
})
