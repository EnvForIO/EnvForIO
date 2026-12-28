import { expect, it } from 'vitest'
import { rowAt, tops } from './row-tops'

const starts = tops([60, 78, 60])

it('rows of their own height follow each other without gaps', () => {
  expect(starts).toEqual([0, 60, 138, 198])
  expect(tops([])).toEqual([0])
})

it('finds the row at a height, and stays within the list', () => {
  expect([0, 59, 60, 137, 138, 500].map(y => rowAt(starts, y))).toEqual([
    0, 0, 1, 1, 2, 2,
  ])
  expect(rowAt(tops([]), 10)).toBe(0)
})
