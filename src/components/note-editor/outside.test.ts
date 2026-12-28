import { ChangeSet, Text } from '@codemirror/state'
import { afterEach, expect, it } from 'vitest'
import { applyOutside, lineChanges } from './outside'
import { openNote } from './test-editor'

afterEach(() => document.body.replaceChildren())

it('finds changes that make one text of another', () => {
  const lines = ['', 'a', 'b', 'c', 'dd', 'de']
  let seed = 7
  const roll = (n: number) => {
    seed = (seed * 48271) % 2147483647
    return seed % n
  }
  const text = () =>
    Array.from({ length: 1 + roll(7) }, () => lines[roll(6)]).join('\n')
  for (let i = 0; i < 5000; i++) {
    const [from, to] = [text(), text()]
    const changes = ChangeSet.of(lineChanges(from, to), from.length)
    expect(changes.apply(Text.of(from.split('\n'))).toString()).toBe(to)
  }
})

it('leaves the cursor where the text around it is', () => {
  const note = openNote('one\ntwo |here\nthree')
  applyOutside(note.view, {
    id: 1,
    from: 'one\ntwo here\nthree',
    text: 'zero\none 1\ntwo here\nthree\nfour',
  })
  expect(note.read()).toBe('zero\none 1\ntwo |here\nthree\nfour')
})

it('keeps what was typed since, and undoes only that', () => {
  const note = openNote('one\ntwo|\nthree')
  note.type('!')
  applyOutside(note.view, {
    id: 1,
    from: 'one\ntwo\nthree',
    text: 'one\ntwo\nthree\nfour',
  })
  expect(note.read()).toBe('one\ntwo!|\nthree\nfour')
  note.undo()
  expect(note.read()).toBe('one\ntwo|\nthree\nfour')
})
