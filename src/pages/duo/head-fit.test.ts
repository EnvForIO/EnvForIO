import { expect, it } from 'vitest'
import { fitting, needed, STACKED, type Widths } from './head-fit'

/** As measured at the default text size, in a card 320 px wide. */
const at: Widths = {
  room: 280,
  gap: 8,
  day: 40, // "Today"
  name: { todo: 51, month: 56, papers: 94, gpus: 49 },
  sign: { wide: 30, tight: 20 },
  edge: 4,
  back: null,
  out: 14,
}
const back = { text: 84, sign: 14 }

it('keeps Tasks and Month in words where mini mode opens', () => {
  expect(fitting(at)).toMatchObject({ names: ['todo', 'month', 'gpus'] })
  expect(fitting({ ...at, room: 400 }).names).toHaveLength(4)
})

it('always has every tab and the day in the narrowest card', () => {
  for (const day of [40, 58])
    for (const isBack of [null, back]) {
      const w = { ...at, room: 200, day, back: isBack }
      const look = fitting(w)
      expect(look.names).toEqual([])
      expect(needed(look, w)).toBeLessThanOrEqual(200)
    }
})

it('has room again for each card that was taken out', () => {
  const { papers: _, ...name } = at.name
  expect(fitting({ ...at, name }).names).toHaveLength(4)
  expect(fitting({ ...at, room: 200, name: { todo: 51, gpus: 49 } })).toBe(
    fitting({ ...at, room: 1000 })
  )
})

it('says "Back to today" before it says the names of all tabs', () => {
  const look = fitting({ ...at, back })
  expect(look).toMatchObject({ names: ['todo', 'month'], back: 'sign' })
  expect(fitting({ ...at, room: 340, back }).back).toBe('text')
})

it('puts the tabs on a line of their own rather than cut a day with its year', () => {
  const w = { ...at, room: 200, back }
  expect(fitting({ ...w, day: 88 })).toBe(STACKED)
  expect(fitting({ ...w, day: 58 })).not.toBe(STACKED)
})
