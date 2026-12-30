import { expect, it } from 'vitest'
import {
  goneTo,
  movedRow,
  noteOf,
  NO_ROW,
  openedFrom,
  rowOf,
  without,
  type NoteRow,
  type RowThing,
} from './note-row'

const note = (id: string): RowThing => ({ kind: 'note', id })
const ids = (row: NoteRow) => row.items.map(item => item.id)
/** a, and from each the next. */
const row = (...names: string[]) =>
  names
    .slice(1)
    .reduce(
      (row, name, i) => openedFrom(row, note(names[i] ?? ''), note(name)),
      rowOf(note(names[0] ?? ''))
    )

it('puts what is opened from a note in the place of all after it', () => {
  const next = openedFrom(row('a', 'b', 'c'), note('a'), note('d'), {
    via: 'D',
  })
  expect(ids(next)).toEqual(['a', 'd'])
  expect(next).toMatchObject({ at: 1, isSwapped: false })
  expect(next.items[1]?.via).toBe('D')
})

it('opens in place of the note itself', () => {
  const next = openedFrom(row('a', 'b', 'c'), note('b'), note('d'), {
    inPlace: true,
  })
  expect(ids(next)).toEqual(['a', 'd'])
  expect(next.isSwapped).toBe(true)
})

it('goes to what is open, and never opens it twice', () => {
  const next = openedFrom(row('a', 'b', 'c'), note('c'), note('a'))
  expect(ids(next)).toEqual(['a', 'b', 'c'])
  expect(next.at).toBe(0)
  // A run and a paper with the same number are two things.
  const run = openedFrom(rowOf(note('a')), note('a'), { kind: 'run', id: 1 })
  const both = openedFrom(run, { kind: 'run', id: 1 }, { kind: 'paper', id: 1 })
  expect(both.items).toHaveLength(3)
})

it('keeps what was opened from a note that is closed', () => {
  const closed = without(row('a', 'b', 'c'), item => item.id === 'b')
  expect(ids(closed)).toEqual(['a', 'c'])
  expect(closed.at).toBe(1)
  const last = without(row('a', 'b'), item => item.id === 'b')
  expect(last.at).toBe(0)
  expect(without(last, () => true)).toBe(NO_ROW)
})

it('follows a rename, of a folder too, with the links as Rust writes them', () => {
  const before = openedFrom(
    rowOf(note('x/a.md')),
    note('x/a.md'),
    note('x/b.md'),
    {
      via: 'b#part',
    }
  )
  expect(movedRow(before, 'x/b.md', 'x/new.md').items[1]).toEqual({
    kind: 'note',
    id: 'x/new.md',
    via: 'new#part',
  })
  expect(ids(movedRow(before, 'x', 'y'))).toEqual(['y/a.md', 'y/b.md'])
  expect(movedRow(before, 'z', 'y')).toBe(before)
})

it('says which note is in use, also beside a card', () => {
  const run = openedFrom(row('a', 'b'), note('b'), { kind: 'run', id: 1 })
  expect(noteOf(run)).toBe('b')
  expect(noteOf(goneTo(run, 0))).toBe('a')
  expect(noteOf(NO_ROW)).toBeNull()
})
