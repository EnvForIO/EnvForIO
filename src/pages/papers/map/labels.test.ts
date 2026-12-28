import { expect, it } from 'vitest'
import { labelBelow, placeLabels, type Circle } from './labels'

const LINE = 14
const wide = (width: number) => ({ width, height: LINE, line: LINE })

const at = (id: string, x: number, y: number, r = 6): Circle => ({
  id,
  x,
  y,
  r,
})

it('writes below, and elsewhere when something is there', () => {
  const [first, second] = placeLabels(
    [at('a', 0, 0), at('b', 0, 14), at('c', 300, 0)],
    () => wide(60)
  )
  expect(first?.y).toBeLessThan(0) // b is below a, so above
  expect(second?.y).toBeGreaterThan(14)
})

it('never lets two labels meet, and leaves out what has no room', () => {
  const crowd = Array.from({ length: 60 }, (_, i) =>
    at(`p${i}`, (i % 8) * 34, Math.floor(i / 8) * 26)
  )
  const labels = placeLabels(crowd, () => wide(80))
  expect(labels[0]?.id).toBe('p0')
  expect(labels.length).toBeLessThan(crowd.length)
  for (const [i, a] of labels.entries())
    for (const b of labels.slice(i + 1))
      expect(Math.abs(a.x - b.x) >= 80 || Math.abs(a.y - b.y) >= LINE).toBe(
        true
      )
})

it('keeps labels inside the edge of the map', () => {
  // Beside "a" is the only room, but 64 px from the circles the map ends.
  const column = [at('b', 0, 0), at('a', 0, 20), at('c', 0, 40)]
  const widths = (a: number) => (id: string) => wide(id === 'a' ? a : 20)
  const ids = (a: number) => placeLabels(column, widths(a)).map(l => l.id)
  expect(ids(50)).toContain('a')
  expect(ids(90)).not.toContain('a')
})

it('always labels the first ones, still without two labels meeting', () => {
  const crowd = Array.from({ length: 40 }, (_, i) =>
    at(`p${i}`, (i % 8) * 34, Math.floor(i / 8) * 30, 5)
  )
  const first = [crowd[18], crowd[12], crowd[27]].filter(c => c !== undefined)
  const rest = crowd.filter(c => !first.includes(c))
  const labels = placeLabels([...first, ...rest], () => wide(80), first.length)
  expect(labels.slice(0, 3).map(l => l.id)).toEqual(['p18', 'p12', 'p27'])
  for (const [i, a] of labels.entries())
    for (const b of labels.slice(i + 1))
      expect(Math.abs(a.x - b.x) >= 80 || Math.abs(a.y - b.y) >= LINE).toBe(
        true
      )
})

it('looks all around a paper that must have its label', () => {
  // Only at the upper right, between the main places, is there room.
  const others = [at('b', 0, 24, 9), at('c', 0, -24, 9), at('d', 26, 8, 9)]
  const [label] = placeLabels(
    [at('a', 0, 0), ...others, at('e', -60, 0, 40), at('f', 200, 0)],
    () => wide(50),
    1
  )
  expect(label?.x).toBeGreaterThan(20)
  expect(label?.y).toBeLessThan(0)
})

it('has a place for a label that must show', () => {
  expect(labelBelow(at('a', 10, 0, 6), wide(40))).toMatchObject({
    id: 'a',
    x: 10,
  })
})

it('keeps a name off the lines, where there is a place without one', () => {
  const [a, b, c] = [at('a', 0, 0), at('b', 0, 200), at('c', 200, 0)]
  const label = (lines: { a: Circle; b: Circle }[]) =>
    placeLabels([a, b, c], () => wide(60), 0, lines)[0]
  expect(label([])?.y).toBeGreaterThan(6) // below, as ever
  expect(label([{ a, b }])?.y).toBeLessThan(0) // the line goes down
})

it('keeps clear of what lies over the map', () => {
  const alone = [{ id: 'a', x: 0, y: 0, r: 5 }]
  const [free] = placeLabels(alone, () => wide(40))
  const below = { left: -30, right: 30, top: 6, bottom: 40 }
  const [moved] = placeLabels(alone, () => wide(40), 0, [], [below])
  expect(free?.y).toBeGreaterThan(5)
  expect(moved?.y).toBeLessThan(5)
})
