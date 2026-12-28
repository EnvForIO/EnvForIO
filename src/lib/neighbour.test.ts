import { expect, it } from 'vitest'
import { neighbour } from './neighbour'

it('is the next one, the one before at the end, or none', () => {
  expect(neighbour([1, 2, 3], 2)).toBe(3)
  expect(neighbour([1, 2, 3], 3)).toBe(2)
  expect(neighbour([1], 1)).toBeNull()
  expect(neighbour([1, 2], 9)).toBeNull()
})
