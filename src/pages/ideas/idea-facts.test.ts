/** The words an idea has in the list, for each of its states. */
import { describe, expect, it } from 'vitest'
import i18n from '@/i18n/config'
import type { Conference, Idea } from '@/lib/tauri-bindings'
import { listLine, whenOf } from './idea-facts'

const t = i18n.t.bind(i18n)
const now = new Date(2026, 11, 28, 9).getTime()
const miccai = {
  key: 'MX/miccai',
  title: 'MICCAI',
  editions: [
    {
      year: 2027,
      projectId: null,
      stages: [{ deadlineAt: new Date(2027, 1, 24, 12).getTime() }],
    },
  ],
} as unknown as Conference
const around = { today: '2026-12-28', now, conferences: [miccai] }

const idea = (more: Partial<Idea>) =>
  ({
    status: 'InProgress',
    venue: '',
    deadline: null,
    openProblems: 0,
    isRunning: false,
    lastRunAt: null,
    touchedAt: new Date(2026, 11, 19, 9).toISOString(),
    ...more,
  }) as Idea
const line = (more: Partial<Idea>) => {
  const { when, news } = listLine(idea(more), around, t)
  return [when?.text, news].filter(Boolean).join(', ')
}

describe('listLine', () => {
  it('has the deadline and the news', () => {
    expect(line({ venue: 'TMI', openProblems: 1 })).toBe('TMI, 1 open question')
    expect(
      line({
        venue: 'miccai',
        openProblems: 1,
        lastRunAt: new Date(2026, 11, 28, 2, 14).getTime(),
      })
    ).toBe('MICCAI 2027, 58 days left, run ended 02:14')
    expect(line({ deadline: '2027-01-02', isRunning: true })).toBe(
      '5 days left, run going'
    )
  })

  it('puts a question before a run of last week', () => {
    const lastRunAt = new Date(2026, 11, 20).getTime()
    expect(line({ lastRunAt })).toBe('run ended Dec 20')
    expect(line({ lastRunAt, openProblems: 2 })).toBe('2 open questions')
  })

  it('says where its paper is instead of the deadline', () => {
    const where = 'AAMAS 2027, reviews out'
    const said = (status: Idea['status']) =>
      listLine(idea({ status, venue: 'AAMAS' }), around, t, where).when?.text
    expect(said('Submitted')).toBe(where)
    expect(said('Writing')).toBe(where)
    expect(said('Done')).toBe(`Done, ${where}`)
  })

  it('says when it was touched, or where it ended', () => {
    expect(line({})).toBe('last touched Dec 19')
    expect(line({ status: 'Submitted', venue: 'CVPR 2027' })).toBe(
      'Submitted, CVPR 2027'
    )
    expect(line({ status: 'OnHold', openProblems: 3 })).toBe('On hold')
  })
})

it('tells late from soon', () => {
  const urgency = (deadline: string) =>
    whenOf(idea({ deadline }), around, t)?.urgency
  expect(urgency('2026-12-27')).toBe('late')
  expect(urgency('2026-12-28')).toBe('soon')
  expect(urgency('2027-03-01')).toBeNull()
})
