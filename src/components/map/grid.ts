/** Finds what is near a place without looking at everything on the map. */
import type { Box, Stroke } from './labels'

const CELL = 96 // px, about the width of a label

export interface Grid<T> {
  add: (item: T, box: Box) => void
  /** In the cells its line goes through. */
  addLine: (item: T, line: Stroke) => void
  /** All that may be in the box or up to `by` px beside it, and some more. */
  near: (box: Box, by?: number) => T[]
  /** Whether one of those passes the test. */
  some: (box: Box, by: number, test: (item: T) => boolean) => boolean
}

const cell = (px: number) => Math.floor(px / CELL)

export function gridOf<T>(): Grid<T> {
  const cells = new Map<number, T[]>()
  const key = (column: number, row: number) => column * 0x100000 + row
  const put = (item: T, column: number, from: number, to: number) => {
    const last = cell(to)
    for (let row = cell(from); row <= last; row++) {
      const there = cells.get(key(column, row))
      if (there) there.push(item)
      else cells.set(key(column, row), [item])
    }
  }
  return {
    add(item, { left, right, top, bottom }) {
      for (let column = cell(left); column <= cell(right); column++)
        put(item, column, top, bottom)
    },
    addLine(item, { a, b }) {
      const [from, to] = a.x < b.x ? [a, b] : [b, a]
      const slope = to.x === from.x ? 0 : (to.y - from.y) / (to.x - from.x)
      for (let column = cell(from.x); column <= cell(to.x); column++) {
        const start = Math.max(from.x, column * CELL)
        const end = Math.min(to.x, (column + 1) * CELL)
        const isUpright = to.x === from.x
        const y = isUpright ? from.y : from.y + slope * (start - from.x)
        const then = isUpright ? to.y : from.y + slope * (end - from.x)
        put(item, column, Math.min(y, then) - 1, Math.max(y, then) + 1)
      }
    },
    near({ left, right, top, bottom }, by = 0) {
      const found = new Set<T>()
      for (let c = cell(left - by); c <= cell(right + by); c++) {
        for (let row = cell(top - by); row <= cell(bottom + by); row++)
          cells.get(key(c, row))?.forEach(item => found.add(item))
      }
      return [...found]
    },
    some({ left, right, top, bottom }, by, test) {
      for (let c = cell(left - by); c <= cell(right + by); c++)
        for (let row = cell(top - by); row <= cell(bottom + by); row++)
          if (cells.get(key(c, row))?.some(test)) return true
      return false
    },
  }
}
