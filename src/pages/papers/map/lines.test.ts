import { expect, it } from 'vitest'
import { linesOf } from './lines'

it('shows strong lines, and at least one for every paper', () => {
  const link = (a: string, b: string, weight: number) => ({ a, b, weight })
  const lines = linesOf([
    link('a', 'd', 0.1),
    link('a', 'b', 0.9),
    link('b', 'c', 0.8),
    link('a', 'c', 0.3),
    link('b', 'd', 0.05),
  ])
  const strong = lines.filter(l => l.isStrong).map(l => l.a + l.b)
  expect(strong).toEqual(['ab', 'bc', 'ac', 'ad'])
  expect(lines[0]?.strength).toBe(1)
  expect(lines.at(-1)?.strength).toBe(0)
})
