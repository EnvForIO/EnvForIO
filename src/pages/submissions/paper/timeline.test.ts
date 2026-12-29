import { expect, it } from 'vitest'
import type {
  Submission,
  SubmissionDate,
  SubmissionEvent,
} from '@/lib/tauri-bindings'
import { openDates } from '../dates'
import { timelineOf, type OpenRow, type PastRow } from './timeline'

const paper = (more: Partial<Submission> = {}): Submission =>
  ({
    kind: 'Journal',
    submittedOn: '2026-01-10',
    stage: 'InReview',
    round: 0,
    outcome: null,
    needs: null,
    next: null,
    dueAt: null,
    reviewsOn: null,
    decisionFrom: null,
    decisionTo: null,
    dates: [],
    ...more,
  }) as Submission

const events = (...list: [string, string, string?, string?][]) =>
  list.map(([what, date, detail = '', decision = ''], i): SubmissionEvent => ({
    id: i + 1,
    what,
    date,
    detail,
    decision,
  }))

const own = (more: Partial<SubmissionDate>): SubmissionDate => ({
  id: 9,
  submissionId: 1,
  kind: 'Other',
  name: 'Copyright form',
  day: '2026-06-01',
  dueAt: null,
  finishOn: '2026-06-01',
  doneOn: null,
  sentBy: null,
  ...more,
})

const past = (row: PastRow) =>
  row.is === 'news'
    ? row.event.decision || row.event.what
    : row.is === 'sent'
      ? `${row.what} sent ${row.day}`
      : row.is
const open = (row: OpenRow) =>
  `${'what' in row ? row.what : row.is} ${row.day ?? '-'}`

/** What is to come in each stage, from the first day on. */
const STAGES = {
  Submitted: { stage: 'Submitted' },
  WithEditor: { stage: 'WithEditor' },
  InReview: { stage: 'InReview' },
  Reviews: { stage: 'ReviewsOut', needs: 'Reply' },
  Replied: { stage: 'ReplySent' },
  Revision: { stage: 'Revision', needs: 'Revise' },
  R1: { stage: 'RevisionSent', round: 1 },
  'R1 in review': { stage: 'InReview', round: 1 },
  Accepted: { stage: 'Decided', outcome: 'Accepted', needs: 'SendFinal' },
  Rejected: { stage: 'Decided', outcome: 'Rejected', needs: 'ChooseNext' },
  Withdrawn: { stage: 'Decided', outcome: 'Withdrawn' },
} satisfies Record<string, Partial<Submission>>

const ofStage = (kind: Submission['kind'], stage: keyof typeof STAGES) => {
  const s = paper({ kind, ...STAGES[stage] })
  const list =
    stage === 'Replied' ? events(['ReplySent', '2026-03-01']) : events()
  return timelineOf(s, list).open.map(row => open(row).replace(' -', ''))
}

it('always shows a journal paper its response letter and final files', () => {
  const all = ['decision', 'Revise', 'SendFinal']
  for (const stage of [
    'Submitted',
    'WithEditor',
    'InReview',
    'Replied',
    'R1',
    'R1 in review',
  ] as const)
    expect(ofStage('Journal', stage)).toEqual(all)
  expect(ofStage('Journal', 'Reviews')).toEqual(['Reply', ...all])
  expect(ofStage('Journal', 'Revision')).toEqual([
    'Revise',
    'decision',
    'SendFinal',
  ])
  expect(ofStage('Journal', 'Accepted')).toEqual(['SendFinal'])
})

it('always shows a conference paper its rebuttal and camera-ready', () => {
  const all = ['reviews', 'Reply', 'decision', 'SendFinal']
  for (const stage of ['Submitted', 'WithEditor', 'InReview'] as const)
    expect(ofStage('Conference', stage)).toEqual(all)
  expect(ofStage('Conference', 'Reviews')).toEqual(all.slice(1))
  expect(ofStage('Conference', 'Replied')).toEqual(all.slice(2))
  expect(ofStage('Conference', 'Revision')).toEqual([
    'Revise',
    'decision',
    'SendFinal',
  ])
  expect(ofStage('Conference', 'Accepted')).toEqual(['SendFinal'])
})

it('expects nothing once it is over', () => {
  for (const kind of ['Conference', 'Journal'] as const) {
    expect(ofStage(kind, 'Rejected')).toEqual([])
    expect(ofStage(kind, 'Withdrawn')).toEqual([])
    const s = paper({ kind, stage: 'Decided', outcome: 'Accepted' })
    expect(timelineOf(s, events(['FinalSent', '2026-06-01'])).open).toEqual([])
  }
})

it('keeps the rows of every round, with when it was due and sent', () => {
  const list = events(
    ['Submitted', '2026-01-10'],
    ['RevisionAsked', '2026-03-01', '2026-05-01 23:59', 'Major revision'],
    // Corrected later, and only then the day it was sent: the steps keep
    // their order, and each asking step has its own date.
    ['DueAt', '2026-07-05', '2026-09-15 23:59'],
    ['RevisionSent', '2026-05-10', 'R1'],
    ['RevisionAsked', '2026-07-01', '', 'Minor revision'],
    ['RevisionSent', '2026-07-20', 'R2']
  )
  const { rounds } = timelineOf(paper({ round: 2 }), list)
  expect(rounds.map(r => [r.round, ...r.rows.map(past)])).toEqual([
    [0, 'submitted', 'Major revision', 'Revise sent 2026-05-10'],
    [1, 'Minor revision', 'Revise sent 2026-07-20'],
    [2],
  ])
  const sent = rounds[0]?.rows.find(row => row.is === 'sent')
  expect(sent?.dueAt).toBe(new Date(2026, 4, 1, 23, 59).getTime())
})

it('knows that a paper entered in R2 has rounds nobody wrote down', () => {
  const s = paper({ round: 2 })
  const list = events(['RevisionAsked', '2026-06-01'])
  expect(timelineOf(s, list).rounds.map(r => [r.round, r.rows.length])).toEqual(
    [
      [0, 1],
      [2, 1],
    ]
  )
  // Written down afterwards.
  const dates = [
    own({ id: 1, kind: 'Revise', name: '', doneOn: '2026-03-01' }),
    own({ id: 2, kind: 'Revise', name: '', doneOn: '2026-05-01' }),
  ]
  const { rounds } = timelineOf(paper({ round: 2, dates }), list)
  expect(rounds.map(r => r.rows.length)).toEqual([2, 1, 1])
})

it('puts dates of the user in their place', () => {
  const s = paper({
    kind: 'Conference',
    stage: 'ReviewsOut',
    needs: 'Reply',
    dueAt: new Date(2026, 5, 10, 4).getTime(),
    decisionFrom: '2026-07-01',
    dates: [
      own({}),
      own({ id: 10, name: 'Travel', day: '2026-08-01' }),
      own({ id: 11, name: 'Grant', doneOn: '2026-02-01' }),
      own({ id: 12, kind: 'SendFinal', name: '', day: '2026-07-20' }),
    ],
  })
  const list = events(['ReviewsOut', '2026-05-20', '2026-06-10 04:00'])
  const { rounds, open: rows } = timelineOf(s, list)
  expect(rounds[0]?.rows.map(past)).toEqual(['submitted', 'own', 'ReviewsOut'])
  expect(rows.map(open)).toEqual([
    'own 2026-06-01',
    'Reply 2026-06-10',
    'decision 2026-07-01',
    'SendFinal 2026-07-20',
    'own 2026-08-01',
  ])
})

it('makes one row of a planned date and the step that sent it', () => {
  const steps = events(
    ['RevisionSent', '2026-02-01', 'R1'],
    ['RevisionSent', '2026-04-01', 'R2'],
    ['RevisionSent', '2026-06-01', 'R3']
  )
  const planned = steps.map(({ id, date }) =>
    own({ id, kind: 'Revise', day: '2026-07-01', doneOn: date, sentBy: id })
  )
  const s = paper({ round: 3, dates: planned })
  const rounds = (of: SubmissionEvent[], dates = planned) =>
    timelineOf({ ...s, round: of.length, dates }, of).rounds.map(
      ({ round, rows }) => [round, ...rows.map(past)]
    )
  expect(rounds(steps)).toEqual([
    [0, 'submitted', 'Revise sent 2026-02-01'],
    [1, 'Revise sent 2026-04-01'],
    [2, 'Revise sent 2026-06-01'],
    [3],
  ])
  const [first] = timelineOf(s, steps).rounds
  expect(first?.rows[1]).toMatchObject({ planned: { day: '2026-07-01' } })
  // The step in the middle is deleted, and its date is open again.
  const left = steps.filter(({ id }) => id !== 2)
  const dates = planned.map(date =>
    date.id === 2 ? { ...date, doneOn: null, sentBy: null } : date
  )
  expect(rounds(left, dates)).toEqual([
    [0, 'submitted', 'Revise sent 2026-02-01'],
    [1, 'Revise sent 2026-06-01'],
    [2],
  ])
  // A decision that ended a planned date sent no version.
  const decided = events(['Accepted', '2026-03-01'])
  const ended = paper({ dates: planned.slice(0, 1) })
  expect(timelineOf(ended, decided).rounds).toHaveLength(1)
})

it('puts what was done before it was sent above that', () => {
  const s = paper({
    dates: [own({ day: '2026-01-05', doneOn: '2026-01-05' })],
  })
  const [first] = timelineOf(s, []).rounds
  expect(first?.rows.map(past)).toEqual(['own', 'submitted'])
})

it('asks for the days of a new round again', () => {
  const s = paper({ round: 1, decisionFrom: '2026-03-01' })
  const list = events(
    ['RevisionAsked', '2026-03-02'],
    ['RevisionSent', '2026-04-01', 'R1']
  )
  expect(timelineOf(s, list).open.map(open)).toEqual([
    'decision -',
    'Revise -',
    'SendFinal -',
  ])
})

it('expects nothing more of a paper that was turned down', () => {
  const s = paper({
    kind: 'Conference',
    outcome: 'Rejected',
    needs: 'ChooseNext',
    dates: [own({})],
  })
  expect(timelineOf(s, []).open.map(open)).toEqual(['own 2026-06-01'])
})

it('leaves out what is over with the decision, and brings it back without', () => {
  const dates = [own({ kind: 'Reply', name: '' }), own({ id: 10 })]
  const kinds = (more: Partial<Submission>) =>
    timelineOf(paper({ kind: 'Conference', dates, ...more }), []).open.map(
      row => (row.is === 'asked' ? row.what : row.is)
    )
  const decided = { stage: 'Decided', outcome: 'Accepted' } as const
  expect(kinds({})).toContain('Reply')
  expect(kinds(decided)).toEqual(['SendFinal', 'own'])
  expect(kinds({ ...decided, outcome: 'Rejected' })).toEqual(['own'])
  const accepted = paper({ dates, ...decided })
  expect(openDates(accepted).map(date => date.id)).toEqual([10])
})

it('makes one row of a letter that answered two planned dates', () => {
  const sent = { kind: 'Revise', name: '', sentBy: 1 } as const
  const { rounds } = timelineOf(
    paper({
      round: 1,
      dates: [
        own({ ...sent, id: 2, day: '2026-02-20', doneOn: '2026-03-02' }),
        own({ ...sent, id: 3, day: '2026-03-10', doneOn: '2026-03-02' }),
      ],
    }),
    events(['RevisionSent', '2026-03-02'])
  )
  const rows = rounds.flatMap(({ rows }) => rows)
  expect(rows.map(row => row.is)).toEqual(['submitted', 'sent'])
  expect(rows.at(-1)).toMatchObject({ planned: { id: 3 } })
  expect(rounds.map(({ round }) => round)).toEqual([0, 1])
})
