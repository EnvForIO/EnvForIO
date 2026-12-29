import { expect, it } from 'vitest'
import type { Placed } from '@/components/map/picture'
import { arrange, type ToArrange } from './arrange'

/** `groups` of ten notes that link to each other, and `alone` without. */
function graph(groups: number, alone: number): ToArrange {
  const lines = Array.from({ length: groups * 10 }, (_, i) => {
    const group = Math.floor(i / 10) * 10
    return [1, 3].map(by => ({
      a: `n${i}`,
      b: `n${group + ((i - group + by) % 10)}`,
    }))
  }).flat()
  const dots = Array.from({ length: groups * 10 + alone }, (_, i) => ({
    id: `n${i}`,
    links: i < groups * 10 ? 4 : 0,
    step: 0,
  }))
  return { dots, lines, hasCentre: false }
}
const far = (a: Placed | undefined, b: Placed | undefined) =>
  Math.hypot((a?.x ?? 0) - (b?.x ?? 0), (a?.y ?? 0) - (b?.y ?? 0))
const mean = (all: number[]) => all.reduce((sum, n) => sum + n, 0) / all.length

it('gives the same picture each time, whatever the order', () => {
  expect(arrange(graph(4, 5))).toEqual(arrange(graph(4, 5)))
  expect(arrange(graph(4, 5)).map(p => p.id)).toEqual(
    graph(4, 5).dots.map(d => d.id)
  )
})

it.each([
  [0, 1],
  [0, 40],
  [1, 3],
  [40, 90],
])('keeps dots apart: %i groups, %i alone', (groups, alone) => {
  const placed = arrange(graph(groups, alone))
  expect(placed).toHaveLength(groups * 10 + alone)
  for (const [i, a] of placed.entries())
    for (const b of placed.slice(i + 1))
      expect(far(a, b)).toBeGreaterThan(a.r + b.r)
})

it('gathers what is linked, and puts the rest below', () => {
  const { dots, lines } = graph(6, 30)
  const placed = arrange({ dots, lines, hasCentre: false })
  const at = new Map(placed.map(p => [p.id, p]))
  const linked = mean(lines.map(l => far(at.get(l.a), at.get(l.b))))
  const others = mean(
    lines.map((l, i) => far(at.get(l.a), at.get(`n${(i * 7) % 60}`)))
  )
  expect(linked).toBeLessThan(others * 0.5)
  const heights = placed.map(p => p.y)
  expect(Math.min(...heights.slice(60))).toBeGreaterThan(
    Math.max(...heights.slice(0, 60))
  )
})

it('keeps the groups of a large graph apart', () => {
  const { dots, lines } = graph(50, 0)
  for (let i = 0; i < 490; i += 7) lines.push({ a: `n${i}`, b: `n${i + 10}` })
  const placed = arrange({ dots, lines, hasCentre: false })
  const middle = (group: number): Placed => {
    const own = placed.slice(group * 10, group * 10 + 10)
    return {
      id: '',
      r: 0,
      x: mean(own.map(p => p.x)),
      y: mean(own.map(p => p.y)),
    }
  }
  const own = placed.map((p, i) => far(p, middle(Math.floor(i / 10))))
  const others = placed.map((p, i) =>
    far(p, middle((Math.floor(i / 10) + 25) % 50))
  )
  expect(mean(own)).toBeLessThan(mean(others) * 0.35)
})

it('puts one thing in the middle and the others in rings around it', () => {
  const count = 60
  const dots = Array.from({ length: count }, (_, i) => ({
    id: `n${i}`,
    links: 1,
    step: i === 0 ? 0 : i < 15 ? 1 : 2,
  }))
  const lines = dots.slice(1).map((dot, i) => ({
    a: dot.step === 1 ? 'n0' : `n${1 + (i % 14)}`,
    b: dot.id,
  }))
  const placed = arrange({ dots, lines, hasCentre: true })
  expect(placed[0]).toMatchObject({ x: 0, y: 0 })
  const ring = (step: number) =>
    placed
      .filter((_, i) => dots[i]?.step === step)
      .map(p => Math.hypot(p.x, p.y))
  expect(mean(ring(1)) + 60).toBeLessThan(mean(ring(2)))
})
