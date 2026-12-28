import { expect, it } from 'vitest'
import { closingDollars } from './dollars'

it.each([
  ['$', 'x', '$'],
  ['so $', '\\', '$'],
  ['a $$', 'x', '$$'],
  ['$2', 'x', '$'],
  ['$10 ', '\\', '$'],
  // Money, and dollars that close a formula or are escaped.
  ['$', '5', ''],
  ['$5', ' ', ''],
  ['$5 ', 'a', ''],
  ['$5', '.', ''],
  ['US$', 'x', ''],
  ['\\$', 'x', ''],
  ['$x$', 'y', ''],
  ['$a + $', 'b', ''],
])('%s then %s adds "%s"', (before, typed, result) => {
  expect(closingDollars(before, typed)).toBe(result)
})
