import { expect, it } from 'vitest'
import type { Placed } from '@/components/map/picture'
import { layoutMap, radiusOf } from './layout'
import { mapOf, paper } from './test-map'

/** One paper with `count` around it, each tied to one before it. */
const around = (count: number) =>
  mapOf(
    Array.from({ length: count + 1 }, (_, i) =>
      paper(`${i}`, { citedHere: i % 6, closeness: 1 - i / (count + 1) })
    ),
    Array.from({ length: count }, (_, i) => ({
      a: `${Math.floor(i / 2)}`,
      b: `${i + 1}`,
      weight: 0.4,
      cites: true,
    }))
  )
/** Two chains of ten, and ten papers tied to none. */
const folder = mapOf(
  Array.from({ length: 30 }, (_, i) => paper(`${i}`)),
  Array.from({ length: 19 }, (_, i) => i)
    .filter(i => i !== 9)
    .map(i => ({ a: `${i}`, b: `${i + 1}`, weight: 0.6, cites: false })),
  false
)

const mean = (list: number[]) =>
  list.reduce((sum, d) => sum + d, 0) / list.length
const apart = (a: Placed | undefined, b: Placed | undefined) =>
  Math.hypot((a?.x ?? 0) - (b?.x ?? 0), (a?.y ?? 0) - (b?.y ?? 0))

it('places a map the same way every time, with the paper in the centre', () => {
  const placed = layoutMap(around(36))
  expect(layoutMap(around(36))).toEqual(placed)
  expect(placed[0]).toMatchObject({ id: '0', x: 0, y: 0 })
  expect(placed).toHaveLength(37)
})

it.each([
  ['around a paper', around(36), 8],
  ['of a folder', folder, 4],
])('keeps circles apart on a map %s', (_, map, gap) => {
  const placed = layoutMap(map)
  for (const [i, a] of placed.entries())
    for (const b of placed.slice(i + 1))
      expect(apart(a, b)).toBeGreaterThan(a.r + b.r + gap)
})

it('puts close papers nearer than distant ones', () => {
  const [, ...far] = layoutMap(around(36)).map(p => Math.hypot(p.x, p.y))
  expect(mean(far.slice(0, 9))).toBeLessThan(mean(far.slice(-9)) * 0.75)
})

it('gathers what is tied, and puts the rest in rows below', () => {
  const placed = layoutMap(folder)
  expect(placed.map(p => p.id)).toEqual(folder.papers.map(p => p.id))
  const next = folder.links.map(l => apart(placed[+l.a], placed[+l.b]))
  const across = placed.slice(0, 10).map((p, i) => apart(p, placed[10 + i]))
  expect(mean(next)).toBeLessThan(mean(across) * 0.6)
  const heights = placed.map(p => p.y)
  expect(Math.min(...heights.slice(20))).toBeGreaterThan(
    Math.max(...heights.slice(0, 20))
  )
})

it('works for one paper alone, and for papers without any tie', () => {
  expect(layoutMap(around(0))).toHaveLength(1)
  const loose = mapOf([paper('a'), paper('b'), paper('c')], [], false)
  const [a, b, c] = layoutMap(loose)
  expect(Math.min(apart(a, b), apart(b, c), apart(a, c))).toBeGreaterThan(20)
})

it('tells citations apart without letting a famous paper fill the map', () => {
  expect(radiusOf(0)).toBe(6)
  expect(radiusOf(4) - radiusOf(1)).toBeGreaterThan(2)
  expect(radiusOf(5000)).toBe(24)
})
