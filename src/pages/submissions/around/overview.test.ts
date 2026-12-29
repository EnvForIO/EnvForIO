import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import i18n from '@/i18n/config'
import type { Deadline, Submission } from '@/lib/tauri-bindings'
import { withSubmissions } from './overview'
import { isSentFor } from './turn'
import { ownDate, submission, toReply } from './test-submission'

const t = i18n.t.bind(i18n)
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 28, 9) })
})
afterAll(() => {
  vi.useRealTimers()
})
const project = (id: number, date: string, daysLeft: number): Deadline => ({
  kind: 'Project',
  id,
  title: `Project ${id}`,
  detail: '',
  date,
  daysLeft,
})

const idea = { id: 7, title: '' } as Submission['idea']

it('puts them among the others, and drops an idea deadline that was met', () => {
  const given = [
    { ...project(7, '2026-12-20', -8), kind: 'Idea' as const },
    project(8, '2027-01-04', 7),
  ]
  const all = [
    toReply(),
    submission({ id: 2, idea, submittedOn: '2026-12-19' }),
  ]
  const list = withSubmissions(given, all, '2026-12-28', t)
  expect(list.map(d => [d.kind, d.id, d.date])).toEqual([
    ['Submission', 1, '2026-12-29'],
    ['Project', 8, '2027-01-04'],
  ])
  // Rejected a year ago, or never sent: it is late.
  const old = submission({ idea, submittedOn: '2025-10-01' })
  for (const others of [[], [old]])
    expect(withSubmissions(given, others, '2026-12-28', t)).toEqual(given)
})

it('names what has no date yet right after what is late, a reply first', () => {
  const open = { dueAt: null, finishOn: null }
  const all = [
    toReply(),
    toReply({ id: 2, ...open, needs: 'SendFinal', venue: 'IEEE RA-L' }),
    toReply({ id: 3, ...open }),
    toReply({ id: 4, ...open, needs: 'ChooseNext' }),
    toReply({ id: 5, ...open, isMyTurn: false, withCoauthor: true }),
  ]
  const late = project(8, '2026-12-20', -8)
  const list = withSubmissions([late], all, '2026-12-28', t)
  expect(list.map(d => [d.kind, d.id, d.date])).toEqual([
    ['Project', 8, '2026-12-20'],
    ['Submission', 3, null],
    ['Submission', 2, null],
    ['Submission', 1, '2026-12-29'],
  ])
  expect(list.slice(1, 3).map(d => d.title)).toEqual([
    'Rebuttal, AAMAS 2027',
    'Camera-ready, IEEE RA-L',
  ])
})

it('names the coauthor once, and calmly', () => {
  const [one] = withSubmissions(
    [],
    [toReply({ withCoauthor: true, isMyTurn: false })],
    '2026-12-28',
    t
  )
  expect(one).toMatchObject({
    detail: 'Message budgets',
    note: 'with a coauthor, finish today',
  })
  expect(one && 'due' in one && one.due?.tone).toBeNull()
})

it('knows which deadline a paper was sent for', () => {
  const sent = submission({ submittedOn: '2026-12-20' })
  expect(isSentFor(sent, '2026-12-08')).toBe(true) // the deadline moved
  expect(isSentFor(sent, '2027-01-15')).toBe(true)
  expect(isSentFor(sent, '2027-01-20')).toBe(false)
  const no = { outcome: 'Rejected' as const, stageSince: '2026-12-28' }
  expect(isSentFor({ ...sent, ...no }, '2026-12-21')).toBe(true)
  expect(isSentFor({ ...sent, ...no }, '2027-01-15')).toBe(false) // a new one
})

it('lists several dates of one paper, each with a key of its own', () => {
  const s = submission({
    dates: [
      ownDate({ day: '2027-01-12' }),
      ownDate({ id: 2, kind: 'Reply', name: '', day: '2027-01-05' }),
    ],
  })
  const list = withSubmissions([], [s], '2026-12-28', t)
  expect(list.map(d => d.date)).toEqual(['2027-01-05', '2027-01-12'])
  expect(list.map(d => d.title)).toEqual([
    'Rebuttal, AAMAS 2027',
    'Copyright form, AAMAS 2027',
  ])
  expect(new Set(list.map(d => 'key' in d && d.key)).size).toBe(2)
})

it('says the deadline once, and the day to finish on under it', () => {
  const evening = new Date(2027, 0, 4, 17).getTime()
  const far = new Date(2027, 0, 19, 17).getTime()
  const s = toReply({
    dates: [
      ownDate({ id: 1, day: '2027-01-04', dueAt: evening }),
      ownDate({ id: 2, day: '2027-01-19', dueAt: far }),
      ownDate({ id: 3, day: '2027-01-04' }),
      ownDate({ id: 4, day: '2026-12-26' }),
    ],
  })
  const list = withSubmissions([], [s], '2026-12-28', t)
  const said = list.map(d => 'due' in d && [d.due?.text, d.due?.tone, d.note])
  expect(said).toEqual([
    ['Dec 26', 'late', ''],
    ['Tomorrow 04:00', 'soon', 'finish today'],
    ['Jan 4 17:00', 'soon', ''],
    ['Jan 4', 'soon', ''],
    ['Jan 19', null, ''],
  ])
})
