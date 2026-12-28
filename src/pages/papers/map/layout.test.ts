import { expect, it } from 'vitest'
import type { MapContent } from '@/lib/tauri-bindings'
import { layoutMap, radiusOf } from './layout'
import { paper } from './test-map'

const content = (count: number): MapContent => ({
  centre: paper('W0', { cited: 5000 }),
  near: Array.from({ length: count }, (_, i) => ({
    paper: paper(`W${i + 1}`, { cited: 10 ** (i % 6) }),
    closeness: 1 - i / count,
  })),
  links: Array.from({ length: count }, (_, i) => ({
    a: `W${Math.floor(i / 2)}`,
    b: `W${i + 1}`,
    weight: 0.4,
  })),
  earlier: [],
  later: [],
})

it('places a map the same way every time, with the paper in the centre', () => {
  const placed = layoutMap(content(36))
  expect(layoutMap(content(36))).toEqual(placed)
  expect(placed[0]).toMatchObject({ id: 'W0', x: 0, y: 0 })
  expect(placed).toHaveLength(37)
})

it('keeps circles apart', () => {
  const placed = layoutMap(content(36))
  for (const [i, a] of placed.entries())
    for (const b of placed.slice(i + 1))
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r + 8)
})

it('puts close papers nearer than distant ones', () => {
  const [, ...around] = layoutMap(content(36)).map(p => Math.hypot(p.x, p.y))
  const mean = (list: number[]) =>
    list.reduce((sum, d) => sum + d, 0) / list.length
  expect(mean(around.slice(0, 9))).toBeLessThan(mean(around.slice(-9)) * 0.75)
})

it('works for one paper alone', () => {
  expect(layoutMap(content(0))).toHaveLength(1)
  expect(layoutMap(content(1))).toHaveLength(2)
})

it('tells citations apart without letting a famous paper fill the map', () => {
  expect(radiusOf(0)).toBe(4)
  expect(radiusOf(11_000) - radiusOf(800)).toBeGreaterThan(4)
  expect(radiusOf(100_000) / radiusOf(800)).toBeGreaterThan(2)
  expect(radiusOf(5_000_000)).toBe(28)
})
