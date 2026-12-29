import { expect, it } from 'vitest'
import { gridOf } from './grid'
import type { Box } from './labels'

const box = (x: number, y: number, by: number): Box => ({
  left: x - by,
  right: x + by,
  top: y - by,
  bottom: y + by,
})

it('misses nothing that is near', () => {
  const grid = gridOf<number>()
  const spots = Array.from({ length: 400 }, (_, i) => ({
    x: ((i * 137) % 2000) - 1000,
    y: ((i * 311) % 1500) - 700,
  }))
  spots.forEach(({ x, y }, i) => grid.add(i, box(x, y, 8)))
  for (const at of [box(0, 0, 60), box(-990, 400, 30), box(301, -299, 5)]) {
    const isIn = ({ x, y }: { x: number; y: number }) =>
      x + 8 > at.left && x - 8 < at.right && y + 8 > at.top && y - 8 < at.bottom
    const inside = spots.flatMap((spot, i) => (isIn(spot) ? i : []))
    expect(grid.near(at)).toEqual(expect.arrayContaining(inside))
    for (const i of inside) expect(grid.some(at, 0, j => j === i)).toBe(true)
  }
})

it('finds a line wherever it goes, and not where it does not', () => {
  const grid = gridOf<string>()
  const dot = (x: number, y: number) => ({ id: '', x, y, r: 0 })
  grid.addLine('slope', { a: dot(-500, -300), b: dot(700, 900) })
  grid.addLine('upright', { a: dot(50, 800), b: dot(50, -800) })
  for (let x = -500; x <= 700; x += 13)
    expect(grid.near(box(x, x + 200, 1))).toContain('slope')
  for (let y = -800; y <= 800; y += 13)
    expect(grid.near(box(50, y, 1))).toContain('upright')
  expect(grid.near(box(600, -600, 20))).toEqual([])
})
