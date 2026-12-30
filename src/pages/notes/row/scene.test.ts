import { expect, it } from 'vitest'
import { openedFrom, rowOf, without, type NoteRow } from '@/store/note-row'
import { keyOf, moveKeys } from './keys'
import { nextScene, settled, type Scene } from './scene'
import { SIZES } from './spots'

const note = (id: string) => ({ kind: 'note', id }) as const
const draw = (
  last: Scene | null,
  row: NoteRow,
  { room = 1000, ready = true } = {}
) =>
  nextScene(
    last,
    row,
    room,
    SIZES,
    item => String(item.id),
    () => ready
  )
const looks = (scene: Scene) =>
  Object.fromEntries(scene.panels.map(p => [p.key, p.look]))

const a = rowOf(note('a'))
const ab = openedFrom(a, note('a'), note('b'))
const abc = openedFrom(ab, note('b'), note('c'))

it('moves nothing until the text of the new one is there', () => {
  const one = draw(null, a)
  const waiting = draw(one, ab, { ready: false })
  expect(waiting.isWaiting).toBe(true)
  expect(looks(waiting)).toEqual({ a: 'here', b: 'coming' })
  expect(waiting.panels[0]).toEqual(one.panels[0]) // also its width
  const next = draw(waiting, ab)
  expect(looks(next)).toEqual({ a: 'here', b: 'here' })
  expect(next.panels.map(p => p.width)).toEqual([496, 496])
  expect(next.panels[1]?.move).toBe('near')
})

it('slides the row when there is no room, and keeps the width of a strip', () => {
  const two = settled(draw(settled(draw(null, a)), ab))
  const three = draw(two, abc)
  expect(three.panels.map(p => p.width)).toEqual([null, 474, 474])
  expect(three.panels[0]).toMatchObject({ x: 0, body: 496 })
  expect(three.panels.every(p => p.move === 'far')).toBe(true)
  // From as far as the row moves, so all go as one.
  const waiting = draw(two, abc, { ready: false })
  const shift = 504 - 44
  expect(waiting.panels[2]?.x).toBe((three.panels[2]?.x ?? 0) + shift)
})

it('puts a new one over what it takes the place of', () => {
  const three = settled(draw(settled(draw(null, ab)), abc))
  const other = openedFrom(abc, note('a'), note('d'))
  const next = draw(three, other)
  expect(looks(next)).toEqual({ a: 'here', b: 'under', c: 'under', d: 'here' })
  expect(Object.keys(looks(settled(next)))).toEqual(['a', 'd'])
})

it('changes places at once when one opens in place', () => {
  const next = draw(
    settled(draw(null, ab)),
    openedFrom(ab, note('b'), note('d'), { inPlace: true })
  )
  expect(looks(next)).toEqual({ a: 'here', d: 'here' })
  expect(next.panels[1]).toMatchObject({ rises: true, move: 'none' })
})

it('lets a closed one go, and takes it back on the way', () => {
  const two = settled(draw(null, ab))
  const going = draw(
    two,
    without(ab, item => item.id === 'b')
  )
  expect(looks(going)).toEqual({ a: 'here', b: 'going' })
  const back = draw(going, ab, { ready: false })
  expect(back.isWaiting).toBe(false) // its text never went away
  expect(looks(back)).toEqual({ a: 'here', b: 'here' })
})

it('stands still when the window changes', () => {
  const two = settled(draw(null, ab))
  const wider = draw(two, ab, { room: 1200 })
  expect(wider.panels.every(p => p.move === 'none')).toBe(true)
  expect(wider.isSettled).toBe(true)
})

it('keeps the key of a note that moves', () => {
  const key = keyOf(note('x/a.md'))
  moveKeys('x', 'y')
  expect(keyOf(note('y/a.md'))).toBe(key)
  expect(keyOf(note('x/a.md'))).not.toBe(key)
})
