import { expect, it } from 'vitest'
import cases from '../../../../src-tauri/src/domain/notes/cite_cases.json'
import equations from '../../../../src-tauri/src/domain/notes/equation_cases.json'
import { equationsOf } from '../math/numbers'
import { openNote } from '../test-editor'
import { citesOf } from './state'
import { written } from './syntax'

it.each(cases)('reads $text as Rust does', ({ text, cites, keys }) => {
  const { all } = citesOf(openNote(text).view.state)
  expect(all.map(cite => text.slice(cite.from, cite.to))).toEqual(cites)
  expect(all.flatMap(cite => cite.parts.map(part => part.key))).toEqual(keys)
})

it.each(equations)('numbers $labels as Rust does', ({ text, labels }) => {
  const found = [...equationsOf(openNote(text).view.state)]
  expect(found.map(([label]) => label)).toEqual(labels)
  expect(found.map(([, { number }]) => number)).toEqual(
    labels.map((_, i) => i + 1)
  )
})

it('writes a key that would not end where it does in braces', () => {
  expect(written('rivera2025silence')).toBe('@rivera2025silence')
  expect(written('a--b')).toBe('@{a--b}')
  expect(written('li2020.')).toBe('@{li2020.}')
})
