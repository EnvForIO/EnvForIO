import { expect, it } from 'vitest'
import { groupsOf } from './groups'
import { paper } from './test-map'

it('finds two groups that only the centre and one weak line join', () => {
  const link = (a: string, b: string, weight: number) => ({ a, b, weight })
  const groups = groupsOf({
    centre: paper('C'),
    near: ['a', 'b', 'c', 'x', 'y', 'z', 'alone'].map(id => ({
      paper: paper(id),
      closeness: 1,
    })),
    links: [
      link('a', 'b', 0.6),
      link('b', 'c', 0.5),
      link('a', 'c', 0.5),
      link('x', 'y', 0.6),
      link('y', 'z', 0.5),
      link('x', 'z', 0.5),
      link('c', 'x', 0.1),
      ...['a', 'x', 'alone'].map(id => link('C', id, 0.9)),
    ],
    earlier: [],
    later: [],
  })
  const of = (id: string) => groups.get(id)
  expect([of('b'), of('c')]).toEqual([of('a'), of('a')])
  expect([of('y'), of('z')]).toEqual([of('x'), of('x')])
  expect(of('a')).not.toBe(of('x'))
  expect(of('alone')).toBe('alone')
  expect(groups.has('C')).toBe(false)
})
