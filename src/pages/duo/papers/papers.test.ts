import { beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n/config'
import type { Submission } from '@/lib/tauri-bindings'
import { ownDate, paper, TODAY } from '@/pages/submissions/list/made-up'
import { moved, onCard } from './pick'
import { nextInTip, shortNext } from './short-next'

const t = i18n.t.bind(i18n)
const at = (month: number, day: number, hour = 23, minute = 59) =>
  new Date(2026, month - 1, day, hour, minute).getTime()
const NOW = at(11, 29, 12, 0) // a Sunday

describe('what is next, in short', () => {
  const said = (is: Partial<Submission>) => {
    const next = shortNext(paper(is), TODAY, t, NOW)
    return (
      next && [[next.name, next.text].filter(Boolean).join(' '), next.urgency]
    )
  }
  const reply = { needs: 'Reply', isMyTurn: true } as const

  it('is a day, with its hour where that matters', () => {
    const due = (dueAt: number, finishOn: string) =>
      said({ ...reply, dueAt, finishOn })
    expect(due(at(12, 3, 19, 0), '2026-12-03')).toEqual(['Thu 19:00', 'soon'])
    expect(due(at(12, 3), '2026-12-03')).toEqual(['Thu', 'soon'])
    expect(due(at(12, 3, 4, 0), '2026-12-02')).toEqual(['Finish Wed', 'soon'])
    expect(due(at(11, 30, 4, 0), TODAY)).toEqual(['Finish today', 'soon'])
    expect(due(at(12, 30, 19, 0), '2026-12-30')).toEqual(['Dec 30', null])
  })

  it('says how late it is, and that a date is missing', () => {
    const due = (dueAt: number) => said({ ...reply, dueAt })
    expect(due(at(11, 27))).toEqual(['2 days late', 'late'])
    expect(due(at(11, 29, 9, 0))).toEqual(['Late', 'late'])
    expect(said(reply)).toEqual(['Set the date', 'soon'])
  })

  it('names a date of the user’s own, but nothing a venue asks for', () => {
    const dates = [ownDate()]
    expect(said({ dates })).toEqual(['Copyright form Wed', 'soon'])
    const camera = ownDate({ kind: 'SendFinal', name: '', day: '2027-01-30' })
    expect(said({ dates: [camera] })).toEqual(['Jan 30', null])
  })

  it('else has the venue’s day, or how long it has taken', () => {
    expect(said({ decisionFrom: '2027-01-22' })).toEqual(['Jan 22', null])
    expect(said({})).toEqual(['12 days', null])
    expect(said({ stageSince: '2026-07-24' })).toEqual(['128 days', 'soon'])
  })

  it('never says what a venue decided', () => {
    const decided = [
      { stage: 'Revision', needs: 'Revise', decision: 'Major revision' },
      { stage: 'Decided', outcome: 'Accepted', needs: 'SendFinal' },
      { stage: 'Decided', outcome: 'Accepted', decision: 'Oral' },
      { stage: 'InReview', round: 1, decision: 'Minor revision' },
    ] as const
    for (const is of decided)
      for (const dueAt of [null, at(12, 9), at(11, 9)])
        expect(said({ ...is, dueAt })?.[0] ?? '').not.toMatch(
          /accept|reject|revis|oral|camera|final/i
        )
  })
})

describe('which papers are on the card', () => {
  const day = (id: number, on: string) =>
    paper({ id, dates: [ownDate({ day: on })] })
  const all = [
    paper({ id: 1 }),
    day(2, '2027-01-20'),
    day(3, '2026-12-02'),
    paper({ id: 4, counts: false, needs: 'ChooseNext', isMyTurn: true }),
    paper({ id: 5, needs: 'Reply', isMyTurn: true }),
    paper({ id: 6 }),
    paper({ id: 7 }),
  ]
  const ids = (from: Submission[], picked: number[] | null) =>
    onCard(from, picked, TODAY, NOW).papers.map(s => s.id)

  it('has by itself what needs the user first, then by date', () => {
    expect(ids(all, null)).toEqual([5, 3, 2, 1, 6])
  })

  it('has those chosen in their order, without what is gone', () => {
    expect(ids(all, [6, 99, 3])).toEqual([6, 3])
    expect(onCard(all, [99, 4], TODAY, NOW).isAutomatic).toBe(true)
  })

  it('follows a paper that was sent on', () => {
    const to = (id: number) => ({ id, venue: 'ICLR 2027', outcome: null })
    const sentOn = [
      paper({ id: 1, counts: false, next: to(2) }),
      paper({ id: 2, counts: false, next: to(3) }),
      paper({ id: 3 }),
    ]
    expect(ids(sentOn, [1])).toEqual([3])
    expect(ids(sentOn, [1, 3])).toEqual([3]) // once
  })

  it('moves one up and down', () => {
    expect(moved([1, 2, 3], 3, -1)).toEqual([1, 3, 2])
    expect(moved([1, 2, 3], 3, 1)).toEqual([1, 2, 3])
  })
})

describe('what is remembered', () => {
  beforeEach(() => vi.resetModules())
  const load = async (kept: string | null) => {
    if (kept === null) localStorage.removeItem('duo-card-papers')
    else localStorage.setItem('duo-card-papers', kept)
    const { useCardPapers } = await import('./papers-store')
    return useCardPapers.getState()
  }

  it('is read again, and never trusted', async () => {
    const first = { picked: null, hidesTitles: false, showsScores: false }
    for (const kept of [null, 'x', 'null', '[]', '{"picked":"3"}'])
      expect(await load(kept)).toMatchObject(first)
    vi.resetModules()
    expect(
      await load('{"picked":[3,"a",1,2,4,5,6],"hidesTitles":true}')
    ).toMatchObject({ picked: [3, 1, 2, 4, 5], hidesTitles: true })
  })

  it('is kept', async () => {
    const { change } = await load(null)
    change({ picked: [2], showsScores: true })
    expect(JSON.parse(localStorage.getItem('duo-card-papers') ?? '')).toEqual({
      picked: [2],
      hidesTitles: false,
      showsScores: true,
    })
  })
})

it('tells no decision in the tip either', () => {
  const dueAt = new Date(2027, 0, 18, 23, 59).getTime()
  const tipOf = (is: Partial<Submission>) => nextInTip(paper(is), TODAY, t, NOW)
  const accepted = tipOf({
    stage: 'Decided',
    outcome: 'Accepted',
    needs: 'SendFinal',
    dueAt,
    finishOn: '2027-01-18',
  })
  expect(accepted).toMatch(/^Due Jan 18.* 23:59$/)
  expect(
    tipOf({ stage: 'Revision', needs: 'Revise', dueAt, finishOn: '2027-01-18' })
  ).toBe(accepted)
  expect(tipOf({ stage: 'Revision', needs: 'Revise' })).toBe('Set the date')
  expect(tipOf({ stage: 'InReview', stageSince: '2026-10-01' })).toMatch(
    /^At the venue for \d+ days$/
  )
})
