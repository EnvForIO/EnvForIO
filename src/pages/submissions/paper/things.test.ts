import { expect, it } from 'vitest'
import i18n from '@/i18n/config'
import { ownDate, paper } from '../list/made-up'
import { thingsOf } from './things'

const t = i18n.t.bind(i18n)
const today = '2030-01-01'
const names = (day: string) =>
  thingsOf(
    paper({
      stage: 'Decided',
      outcome: 'Accepted',
      needs: 'SendFinal',
      isMyTurn: true,
      dueAt: new Date(2030, 1, 20, 23, 59).getTime(),
      finishOn: '2030-02-20',
      dates: [ownDate({ name: 'Registration', day, finishOn: day })],
    }),
    today,
    t
  ).map(({ own }) => own?.name ?? 'final files')

it('names the next date first, also weeks ahead, as the list does', () => {
  expect(names('2030-02-10')).toEqual(['Registration', 'final files'])
  expect(names('2030-03-10')).toEqual(['final files'])
})

it('names the next date first also before a letter that was only planned', () => {
  const letter = ownDate({ id: 2, kind: 'Revise', name: '', day: '2030-02-25' })
  const talk = ownDate({ id: 3, name: 'Talk', day: '2030-02-20' })
  const idsOf = (...dates: (typeof talk)[]) =>
    thingsOf(paper({ kind: 'Journal', dates }), today, t).map(
      ({ own }) => own?.id
    )
  expect(idsOf(letter, talk)).toEqual([3, 2])
  expect(idsOf(letter)).toEqual([2])
  expect(idsOf(talk)).toEqual([]) // weeks ahead, with nothing to send
})
