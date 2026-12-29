import { expect, it } from 'vitest'
import i18n from '@/i18n/config'
import type { Submission, Task } from '@/lib/tauri-bindings'
import { deadlineText, hourOn, marksOn } from './marks'
import { ownDate, submission, toReply } from './test-submission'

const t = i18n.t.bind(i18n)
const today = '2026-12-28'
const now = new Date(2026, 11, 28, 9).getTime()
const on = (
  all: Submission[],
  date: string,
  tasks: Record<string, Task[]> = {},
  from = '2026-12-01'
) =>
  marksOn(all, date, { tasksOn: day => tasks[day] ?? [], from, today, now, t })
const texts = (s: Submission, ...dates: string[]) =>
  dates.map(date => on([s], date).map(mark => mark.text)[0])

it('puts a deadline at night on the day before, with its hour', () => {
  expect(on([toReply()], '2026-12-29')).toEqual([])
  expect(on([toReply()], today)).toMatchObject([
    { text: 'Rebuttal due Tue 04:00, AAMAS 2027', time: '', tone: 'soon' },
  ])
  const evening = toReply({
    needs: 'SendFinal',
    dueAt: new Date(2026, 11, 27, 19, 59).getTime(),
    finishOn: '2026-12-27',
  })
  expect(on([evening], '2026-12-27')).toMatchObject([
    { text: 'Camera-ready due, AAMAS 2027', time: '19:59', tone: 'late' },
  ])
  expect(on([{ ...evening, withCoauthor: true }], '2026-12-27')).toMatchObject([
    { tone: 'later' },
  ])
})

it('shows a range of decisions on its days, a long one at its ends', () => {
  const s = submission({ decisionFrom: '2027-01-21', decisionTo: '2027-01-22' })
  const said = 'Decision, AAMAS 2027'
  expect(texts(s, '2027-01-20', '2027-01-21', '2027-01-22')).toEqual([
    undefined,
    said,
    said,
  ])
  const long = { ...s, decisionTo: '2027-02-21' }
  expect(texts(long, '2027-01-21', '2027-01-30', '2027-02-21')).toEqual([
    'Earliest decision, AAMAS 2027',
    undefined,
    'Latest decision, AAMAS 2027',
  ])
  expect(texts({ ...s, decisionTo: null }, '2027-01-21')).toEqual([said])
})

it('drops a day to come once the thing came earlier', () => {
  const dates = { reviewsOn: '2027-01-05', decisionFrom: '2027-01-20' }
  expect(texts(submission(dates), '2027-01-05')).toHaveLength(1)
  expect(on([submission(dates)], '2027-01-05')).toHaveLength(1)
  const out = submission({ ...dates, stage: 'ReviewsOut' })
  expect(on([out], '2027-01-05')).toEqual([])
  expect(on([{ ...out, outcome: 'Accepted' }], '2027-01-20')).toEqual([])
  // What is over stays.
  expect(on([{ ...out, reviewsOn: '2026-12-20' }], '2026-12-20')).toHaveLength(
    1
  )
})

it('leaves the day to finish to its own task, and has the hour on the last', () => {
  const s = toReply({ taskId: 7 })
  const task = { id: 7, doneAt: null } as Task
  const kinds = (date: string, its: Task) =>
    on([s], date, { [today]: [its] }).map(m => `${m.time} ${m.text}`)
  expect(kinds(today, task)).toEqual([])
  expect(kinds('2026-12-29', task)).toEqual(['04:00 Rebuttal due, AAMAS 2027'])
  for (const other of [
    { ...task, doneAt: 'x' },
    { ...task, id: 8 },
  ]) {
    expect(kinds(today, other)).toEqual([' Rebuttal due Tue 04:00, AAMAS 2027'])
    expect(kinds('2026-12-29', other)).toEqual([])
  }
  // The day to finish is before the first one in sight.
  expect(on([s], '2026-12-29', {}, '2026-12-29')).toMatchObject([
    { time: '04:00' },
  ])
  expect(deadlineText([s], 7, t)).toBe('Rebuttal due Tue 04:00')
})

it('gives the hour to the task when all is on one day', () => {
  const evening = toReply({
    taskId: 7,
    dueAt: new Date(2026, 11, 28, 19, 59).getTime(),
  })
  const task = { id: 7, doneAt: null } as Task
  expect(on([evening], today, { [today]: [task] })).toEqual([])
  expect(hourOn([evening], 7, today)).toBe('19:59')
  expect(hourOn([evening], 7, '2026-12-27')).toBeNull() // planned earlier
  expect(hourOn([toReply({ taskId: 7 })], 7, today)).toBeNull()
})

it('tells two papers at one venue apart', () => {
  const two = [toReply(), submission({ id: 2, title: 'Bandits' })]
  expect(on(two, today)[0]?.text).toBe(
    'Rebuttal due Tue 04:00, AAMAS 2027, Message budgets'
  )
})

it('has every open date the user added, by the same rules', () => {
  const night = new Date(2026, 11, 30, 3).getTime()
  const s = submission({
    dates: [
      ownDate({ name: 'Registration', day: '2026-12-26' }),
      ownDate({ id: 2, kind: 'Reply', name: '', day: today }),
      ownDate({ id: 3, dueAt: night, finishOn: '2026-12-29' }),
      ownDate({ id: 4, name: 'Poster', day: today, doneOn: today }),
    ],
  })
  const said = (date: string, of = s) =>
    on([of], date).map(m => [m.time, m.text, m.tone])
  expect(said('2026-12-26')).toEqual([['', 'Registration, AAMAS 2027', 'late']])
  expect(said(today)).toEqual([['', 'Rebuttal due, AAMAS 2027', 'soon']])
  expect(said('2026-12-29')).toEqual([
    ['', 'Copyright form, Wed 03:00, AAMAS 2027', 'soon'],
  ])
  expect(said('2026-12-30')).toEqual([])
  // They stay the user's own.
  expect(said(today, { ...s, withCoauthor: true })[0]?.[2]).toBe('soon')
  expect(said(today, { ...s, outcome: 'Rejected' })).toEqual([])
})
