import { expect, it } from 'vitest'
import { linesOf } from './lines'

it('ranks lines from the strongest to the weakest', () => {
  const lines = linesOf([
    { a: 'a', b: 'c', weight: 0.3 },
    { a: 'a', b: 'b', weight: 0.9 },
    { a: 'b', b: 'c', weight: 0.8 },
  ])
  expect(lines.map(l => [l.a + l.b, l.strength])).toEqual([
    ['ab', 1],
    ['bc', 0.5],
    ['ac', 0],
  ])
})
