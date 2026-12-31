import { Text } from '@codemirror/state'
import { expect, it } from 'vitest'
import { sectionAt, sectionsOf } from './sections'

const doc = (text: string) => Text.of(text.split('\n'))
const read = (text: string) =>
  sectionsOf(doc(text)).map(({ text: name, level, lines, todos }) => [
    name,
    level,
    lines,
    todos,
  ])

it('has a section for each heading but the title', () => {
  expect(
    read('# Note\nintro\n## A\none\n\n### B\ntwo\n\n## C\n- [ ] x\n- [x] y\n')
  ).toEqual([
    ['A', 2, 4, 0],
    ['B', 3, 1, 0],
    ['C', 2, 2, 1],
  ])
})

it('takes a first heading for one of several when they are equal', () => {
  expect(read('# One\na\n\n# Two\nb').map(([name]) => name)).toEqual([
    'One',
    'Two',
  ])
})

it('is not taken in by code, formulas, comments and properties', () => {
  const text = [
    '---',
    '# a comment',
    'title: x',
    '---',
    '## A',
    '```python',
    '# not one',
    '- [ ] nor this',
    '```',
    '- item',
    '  ~~~',
    '  # no',
    '  ~~~',
    '$$',
    '# x',
    '$$ {#eq:a}',
    '<!--',
    '# hidden',
    '-->',
    '> ```',
    '# After an open quote',
    '#tag',
    '####### seven',
  ].join('\n')
  expect(read(text).map(([name]) => name)).toEqual(['A', 'After an open quote'])
})

it('is not taken in by LaTeX that has its end', () => {
  const text = [
    '## A',
    '\\begin{align}',
    'a &= b \\\\',
    '',
    '# x',
    '- [ ] y',
    '\\end{align}',
    '## B',
    '\\begin{align}',
    'a',
    '## C',
    '> \\begin{align}',
    '# D',
    '\\end{align}',
    'the \\begin{align}',
  ].join('\n')
  expect(read(text).map(([name, , , todos]) => [name, todos])).toEqual([
    ['A', 0],
    ['B', 0],
    ['C', 0],
    ['D', 0],
  ])
})

it('takes words between two rules for a text', () => {
  expect(read('---\n## A\nwords\n---\n## B\ny').map(([name]) => name)).toEqual([
    'A',
    'B',
  ])
})

it('reads on when what looks like properties never ends', () => {
  expect(read('---\n## A\nx\n## B\ny').map(([name]) => name)).toEqual([
    'A',
    'B',
  ])
})

it('leaves the texts of footnotes out of the last section', () => {
  const text = '## A\na[^1]\n\n## B\nb\n\n[^1]: said\n\n    more\n'
  const [, b] = sectionsOf(doc(text))
  expect(text.slice(b?.head, b?.to)).toBe('\nb')
})

it('ends before the next heading, and with the last text of the note', () => {
  const text = '## A\na\n\n\n## B\nb\n\n'
  const [a, b] = sectionsOf(doc(text))
  expect(text.slice(a?.head, a?.to)).toBe('\na\n\n')
  expect(text.slice(b?.head, b?.to)).toBe('\nb')
})

it('says a heading as it reads', () => {
  expect(
    read(
      '## **Bold** `x_1` and [[Note|this]] ##\na\n## [a](b) $x_1$ snake_case_name *b*[^1]\nb'
    ).map(([name]) => name)
  ).toEqual(['Bold x_1 and this', 'a $x_1$ snake_case_name b'])
})

it('tells headings with the same words apart, and finds the one at a place', () => {
  const text = doc('top\n## A\na\n## A\nb')
  expect(sectionsOf(text).map(({ key }) => key)).toEqual(['A\n1', 'A\n2'])
  expect(sectionAt(text, 0)).toBeNull()
  expect(sectionAt(text, 4)?.key).toBe('A\n1')
  expect(sectionAt(text, text.length)?.key).toBe('A\n2')
})
