import { expect, it } from 'vitest'
import { bestOf, rankOf } from './match'

it('finds words in any order, in the name or beside it', () => {
  expect(rankOf('Sparse Attention', 'Child et al., 2019', 'child sparse')).toBe(
    4
  )
  expect(rankOf('Sparse Attention', '', 'attention sparse')).toBe(2)
  expect(rankOf('Sparse Attention', 'Child', 'child dense')).toBeNull()
  expect(rankOf('Übersicht der Müller-Notiz', '', 'muller')).toBe(2)
  expect(rankOf('稀疏注意力', '', '注意力')).toBe(3)
})

it('puts the closest name first', () => {
  const names = [
    'On overview talks', // every word starts one of its words
    'Overview talk',
    'Preoverview', // only somewhere inside
    'Overview',
  ]
  const textOf = (name: string) => ({ name, about: 'overview' })
  const found = bestOf([...names, 'Else'], 'overview', textOf)
  expect(found.map(f => f.thing)).toEqual([
    'Overview',
    'Overview talk',
    'On overview talks',
    'Preoverview',
    'Else',
  ])
  expect(bestOf(names, 'overview', textOf, 2)).toHaveLength(2)
})
