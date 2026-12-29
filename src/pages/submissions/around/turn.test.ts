import { expect, it } from 'vitest'
import { ownDate, submission, toReply } from './test-submission'
import { toDo } from './turn'
import { isYourTurn } from '../words'

const today = '2026-12-28'
const now = new Date(2026, 11, 28, 9).getTime()
const due = (id: number, day: number) =>
  toReply({
    id,
    dueAt: new Date(2026, 11, day, 19).getTime(),
    finishOn: `2026-12-${day}`,
  })

it('has what can still be met first, then the late and the undated', () => {
  const open = { dueAt: null, finishOn: null }
  const all = [
    due(1, 31),
    due(2, 26),
    due(3, 29),
    toReply({ id: 4 }), // Tuesday 04:00, so today
    toReply({ id: 5, ...open, needs: 'Revise' }),
    toReply({ id: 6, ...open }),
    toReply({ id: 7, ...open, needs: 'ChooseNext' }),
    toReply({ id: 8, isMyTurn: false }), // a coauthor's
    submission({ id: 9 }),
  ]
  expect(toDo(all, today, now).map(item => item.submission.id)).toEqual([
    4, 3, 2, 6, 5, 1,
  ])
})

it('takes each open date of a paper by itself', () => {
  const s = toReply({
    dates: [
      ownDate({ id: 1, day: '2026-12-31' }),
      ownDate({ id: 2, day: '2026-12-26' }),
      ownDate({ id: 3, day: today }), // all of today is left
      ownDate({ id: 4, day: '2027-01-20' }),
      ownDate({ id: 5, day: today, doneOn: today }),
    ],
  })
  const ids = (of: typeof s) => toDo([of], today, now).map(item => item.own?.id)
  expect(ids(s)).toEqual([undefined, 3, 2, 1])
  // A coauthor replies: the user's own dates stay.
  const shared = { ...s, withCoauthor: true, isMyTurn: false }
  expect(ids(shared)).toEqual([3, 2, 1])
  for (const { submission: paper } of toDo([s, shared], today, now))
    expect(isYourTurn(paper, today)).toBe(true)
})
