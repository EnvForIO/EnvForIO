import { expect, it } from 'vitest'
import { COLORS, nextColor } from './colors'

const project = (color = '', isArchived = false) => ({ color, isArchived })

it('gives a new project a colour no open one has, while there is one', () => {
  expect(nextColor([])).toBe(COLORS[0])
  expect(nextColor([project(COLORS[0])])).toBe(COLORS[1])
  expect(nextColor([project(COLORS[1])])).toBe(COLORS[0])
  expect(nextColor([project(COLORS[0], true)])).toBe(COLORS[0])
  const all = COLORS.map(color => project(color))
  expect(nextColor(all)).toBe(COLORS[0])
  expect(nextColor([...all, project(COLORS[0])])).toBe(COLORS[1])
})
