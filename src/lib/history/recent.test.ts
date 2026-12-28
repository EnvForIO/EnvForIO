import { expect, it } from 'vitest'
import { opened, type Opened, type Thing } from './recent'

const idea = (id: number): Thing => ({ kind: 'idea', id })
const open = (ids: number[], pace: number) =>
  ids
    .reduce<Opened[]>((r, id, i) => opened(r, idea(id), i * pace), [])
    .map(one => one.thing.id)

it('has the last one first, each once, without those passed quickly', () => {
  expect(open([1, 2, 3, 1], 5_000)).toEqual([1, 3, 2])
  expect(open([1, 2, 3], 90)).toEqual([3])
})
