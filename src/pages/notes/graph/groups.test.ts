import { expect, it } from 'vitest'
import { groupsOf } from './groups'

it('finds what is linked among itself, over a few links to others', () => {
  // Five circles of eight, each also linked across, and one link on.
  const lines = Array.from({ length: 40 }, (_, i) => {
    const start = Math.floor(i / 8) * 8
    return [1, 3].map((by): [number, number] => [
      i,
      start + ((i - start + by) % 8),
    ])
  }).flat()
  for (let g = 0; g < 4; g++) lines.push([g * 8, g * 8 + 8])
  const groups = groupsOf(41, lines) // and one alone
  expect(new Set(groups).size).toBe(6)
  for (let i = 0; i < 40; i++)
    expect(groups[i]).toBe(groups[Math.floor(i / 8) * 8])
  expect(groupsOf(41, lines)).toEqual(groups)
})

it('ends for nothing, and for no links', () => {
  expect(groupsOf(0, [])).toEqual([])
  expect(groupsOf(3, [])).toEqual([0, 1, 2])
})
