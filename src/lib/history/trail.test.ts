import { expect, it } from 'vitest'
import { move, visit, type Trail } from './trail'

const EMPTY: Trail<string> = { steps: [], at: 0 }
const SLOW = 5_000 // ms on each place

/** Goes to places by name; what is after a "/" is the selection there. */
const nameOf = (place: string) => place.split('/')[0] ?? place
const walk = (places: string[], from = EMPTY, pace = SLOW) =>
  places.reduce((trail, place, i) => {
    const last = trail.steps[trail.at]?.since ?? 0
    return visit(trail, place, nameOf, last + (i === 0 ? SLOW : pace))
  }, from)
const places = (trail: Trail<string>) => trail.steps.map(s => s.place)
const shown = (trail: Trail<string>) => trail.steps[trail.at]?.place
const go = (trail: Trail<string>, by: -1 | 1, gone: string[] = []) =>
  move(trail, by, nameOf, place => Promise.resolve(!gone.includes(place)))

it('goes back and forward again', async () => {
  let trail = walk(['list:MyDay', 'project:3', 'ideas:7'])
  trail = await go(await go(trail, -1), -1)
  expect(shown(trail)).toBe('list:MyDay')
  expect(shown(await go(trail, -1))).toBe('list:MyDay') // nothing before it
  trail = await go(await go(trail, 1), 1)
  expect(shown(trail)).toBe('ideas:7')
  expect(shown(await go(trail, 1))).toBe('ideas:7')
})

it('drops what was forward when going somewhere new', async () => {
  const back = await go(walk(['stats', 'monitor', 'reader']), -1)
  expect(places(walk(['ideas:1'], back))).toEqual([
    'stats',
    'monitor',
    'ideas:1',
  ])
})

it('keeps the last selection of a place, and what is forward of it', async () => {
  const back = await go(walk(['list:MyDay', 'project:3', 'monitor']), -1)
  const trail = walk(['project:3/task 9'], back)
  expect(places(trail)).toEqual(['list:MyDay', 'project:3/task 9', 'monitor'])
})

it('skips deleted things, and never shows the same place twice in a row', async () => {
  const trail = walk(['stats', 'ideas:1', 'project:2', 'ideas:1'])
  const back = await go(trail, -1, ['project:2'])
  expect(shown(back)).toBe('stats') // not Idea 1 again
  expect(places(back)).toEqual(['stats', 'ideas:1'])
  expect(
    places(await go(trail, -1, ['stats', 'ideas:1', 'project:2']))
  ).toEqual(['ideas:1'])
})

it('leaves out what was only passed in a list', () => {
  const passing = walk(['stats', 'papers:A', 'papers:B', 'papers:C'], EMPTY, 90)
  expect(places(passing)).toEqual(['stats', 'papers:C'])
  // Another page is always a stop, however short.
  expect(places(walk(['stats', 'monitor', 'stats'], EMPTY, 90))).toHaveLength(3)
  const there = walk(['papers:A'])
  expect(places(walk(['papers:B', 'papers:A'], there, 90))).toEqual([
    'papers:A',
  ])
})

it('replaces a page with nothing open by what opens in it', () => {
  expect(places(walk(['stats', 'notes', 'notes:a.md']))).toEqual([
    'stats',
    'notes:a.md',
  ])
  // Deleting the open idea leaves its page.
  expect(places(walk(['stats', 'ideas:1', 'ideas']))).toEqual([
    'stats',
    'ideas',
  ])
})
