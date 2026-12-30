import { expect, it } from 'vitest'
import { goneTo, type NoteRow, type RowItem } from '@/store/note-row'
import { placesOf, shownIn, SIZES } from './spots'

/** "nnr": two notes and a run. */
const row = (kinds: string, at = kinds.length - 1): NoteRow => ({
  items: [...kinds].map((kind, i): RowItem =>
    kind === 'n' ? { kind: 'note', id: `${i}` } : { kind: 'run', id: i }
  ),
  at,
  from: at,
  to: at,
  isSwapped: false,
})
const shown = (row: NoteRow, room: number) => {
  const { from, to } = shownIn(row, room, SIZES)
  return [from, to]
}

it('shows as many as fit, the last one and those before it', () => {
  expect(shown(row('n'), 300)).toEqual([0, 0])
  expect(shown(row('nn'), 800)).toEqual([0, 1])
  expect(shown(row('nnn'), 1000)).toEqual([1, 2])
  expect(shown(row('nnn'), 1200)).toEqual([0, 2])
  expect(shown(row('nr'), 750)).toEqual([0, 1])
})

it('shows one in a narrow window, without strips', () => {
  const { spots, from, to } = placesOf(row('nnn', 1), 600, SIZES)
  expect([from, to]).toEqual([1, 1])
  expect(spots.map(spot => spot.isHidden)).toEqual([true, false, true])
  expect(spots[1]).toMatchObject({ x: 0, width: 600 })
})

it('keeps who is whole while another of them is used, and moves for a strip', () => {
  const wide = { ...row('nnnn'), from: 2, to: 3 }
  expect(shown(goneTo(wide, 2), 1000)).toEqual([2, 3])
  // To the left the next ones come along, to the right those before.
  expect(shown(goneTo(wide, 0), 1000)).toEqual([0, 1])
  expect(shown({ ...goneTo(wide, 3), from: 0, to: 1 }, 1000)).toEqual([2, 3])
})

it('fills the row to its edges, with no note under its least width', () => {
  for (const kinds of ['n', 'nn', 'nnn', 'nnnnnn', 'nr', 'nrn', 'nnrrn', 'rr'])
    for (let at = 0; at < kinds.length; at++)
      for (let room = 400; room < 2600; room += 37) {
        const { spots, from, to } = placesOf(row(kinds, at), room, SIZES)
        let edge = 0
        for (const spot of spots.filter(spot => !spot.isHidden)) {
          expect(spot.x).toBeGreaterThanOrEqual(edge)
          expect(spot.x - edge).toBeLessThan(kinds.length)
          edge = spot.x + (spot.width ?? SIZES.strip) + SIZES.gap
        }
        const rest = room - (edge - SIZES.gap)
        expect(rest).toBeGreaterThanOrEqual(0)
        expect(rest).toBeLessThan(kinds.length)
        expect(at >= from && at <= to).toBe(true)
        for (const [i, { width }] of spots.entries())
          if (width !== null && to > from)
            expect(width).toBeGreaterThanOrEqual(
              kinds[i] === 'n' ? SIZES.note : SIZES.card
            )
      }
})

it('says how many more are behind the outer strip', () => {
  const { spots } = placesOf(row('nnnnnn'), 900, SIZES)
  expect(spots.map(({ more }) => more)).toEqual([0, 0, 2, 0, 0, 0])
  expect(spots.map(({ isHidden }) => isHidden)).toEqual([
    true,
    true,
    false,
    false,
    false,
    false,
  ])
})

it('keeps the lines while strips come', () => {
  const lines = (row: NoteRow) => placesOf(row, 1200, SIZES).lines
  const four = { ...row('nnnnn'), from: 3, to: 4 }
  const three = { ...row('nnnn'), from: 2, to: 3 }
  expect(lines(four)).toBe(lines(three))
  expect(lines(row('n'))).toBeNull()
})
