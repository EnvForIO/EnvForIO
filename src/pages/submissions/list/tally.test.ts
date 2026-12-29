import { describe, expect, it } from 'vitest'
import type { Submission } from '@/lib/tauri-bindings'
import { ownDate, paper, TODAY } from './made-up'
import {
  byNextDate,
  FIGURES,
  GROUPINGS,
  groupsOf,
  needsYou,
  ROLES,
  shownOf,
  tally,
} from './tally'

const conference = { kind: 'Conference', publisher: 'OpenReview' } as const
const PAPERS: Submission[] = [
  paper({
    ...conference,
    id: 1,
    venue: 'AAMAS 2027',
    stage: 'ReviewsOut',
    needs: 'Reply',
    dueAt: 2000,
    isMyTurn: true,
  }),
  paper({ ...conference, id: 2, venue: 'ICLR 2027', author: 'Last' }),
  paper({
    ...conference,
    id: 3,
    venue: 'NeurIPS 2026',
    outcome: 'Rejected',
    needs: 'ChooseNext',
    isMyTurn: true,
    counts: false,
  }),
  paper({ id: 4, author: 'Second' }),
  paper({ id: 5, author: 'Middle', isCorresponding: true, publisher: 'ieee' }),
  paper({
    id: 6,
    outcome: 'Accepted',
    needs: 'SendFinal',
    dueAt: 1000,
    isMyTurn: true,
    isCorresponding: true,
  }),
  paper({ id: 7, publisher: '' }),
]

describe('the numbers', () => {
  it('leave out what no longer counts, except in "need you"', () => {
    const all = tally(PAPERS, 'papers', null, TODAY)
    expect(all.figures).toEqual({
      papers: 6,
      inReview: 5,
      accepted: 1,
      needYou: 3,
    })
    expect([all.conferences, all.journals]).toEqual([2, 4])
    expect(all.roles).toEqual({
      First: 3,
      Second: 1,
      Corresponding: 2,
      Last: 1,
      Middle: 0,
    })
  })

  it('are what a click on them shows, with groups that add up to it', () => {
    for (const role of [null, ...ROLES])
      for (const figure of FIGURES) {
        const { figures } = tally(PAPERS, 'papers', role, TODAY)
        const rows = shownOf(PAPERS, figure, role, TODAY)
        const counted = figure === 'papers' ? rows.filter(s => s.counts) : rows
        expect(counted).toHaveLength(figures[figure])
        if (role)
          expect(tally(PAPERS, figure, null, TODAY).roles[role]).toBe(
            figures[figure]
          )
        for (const by of GROUPINGS) {
          const groups = groupsOf(rows, by)
          const sum = groups.reduce((n, g) => n + g.papers + g.notCounted, 0)
          expect(sum).toBe(rows.length)
          if (figure === 'papers')
            expect(groups.reduce((n, g) => n + g.papers, 0)).toBe(
              figures.papers
            )
        }
      }
  })
})

it('groups by publisher, the largest first and those without one last', () => {
  const groups = groupsOf(PAPERS, 'publisher')
  expect(groups.map(g => [g.key, g.papers, g.notCounted])).toEqual([
    ['IEEE', 3, 0],
    ['OpenReview', 2, 1],
    ['', 1, 0],
  ])
})

it('puts what waits for the user by date, where to go next last', () => {
  expect(needsYou(PAPERS, TODAY).map(s => s.id)).toEqual([6, 1, 3])
  const unknown = paper({ id: 9, needs: 'Reply', isMyTurn: true })
  const now = 1500 // paper 6 is late, 1 is not
  expect(needsYou([...PAPERS, unknown], TODAY, now).map(s => s.id)).toEqual([
    6, 9, 1, 3,
  ])
})

it('counts a date of the user’s own that is near, and sorts by it', () => {
  const now = new Date(2026, 10, 29, 12).getTime()
  const near = paper({ id: 11, dates: [ownDate()] })
  const far = paper({ id: 12, dates: [ownDate({ day: '2027-01-30' })] })
  const none = paper({ id: 13 })
  const rows = [none, far, near]
  expect(tally(rows, 'papers', null, TODAY).figures.needYou).toBe(1)
  expect(shownOf(rows, 'needYou', null, TODAY)).toEqual([near])
  expect(needsYou(rows, TODAY, now)).toEqual([near])
  expect(byNextDate(rows, now).map(s => s.id)).toEqual([11, 12, 13])
})
