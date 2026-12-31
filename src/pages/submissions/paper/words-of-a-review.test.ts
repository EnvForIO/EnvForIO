import { expect, it } from 'vitest'
import i18n from '@/i18n/config'
import type { Review, ReviewPoint, Submission } from '@/lib/tauri-bindings'
import { aoeText, dueText, dueTyped, momentOf, readDue } from '../due'
import { eventText, planText } from './event-text'
import { matchTexts } from './match-texts'
import { readNumber } from './numbers'
import { numberedItems } from './numbered'
import { passageOf, segmentsOf } from './passages'
import { allToMarkdown, replyGroups, toMarkdown } from './replies'
import { toHtml } from './rich-copy'
import { movedBy, movedTo, reordered } from './rounds'

const select = (text: string, words: string, nth = 0) => {
  let from = -1
  for (let i = 0; i <= nth; i++) from = text.indexOf(words, from + 1)
  return passageOf(text, from, from + words.length)
}

it('keeps whole words, without the space around them', () => {
  expect(select('Why no baselines here?', 'o baseli')).toBe('no baselines')
  expect(select('a  b', '  ')).toBeNull()
  expect(select('没有与基线比较。', '基线')).toBe('基线')
})

it('leaves out the number its reviewer gave it', () => {
  const text = 'Major:\n2. No results on noise.\nW3: Few seeds.'
  expect(select(text, '2. No results')).toBe('No results')
  expect(select(text, 'W3: Few seeds.')).toBe('Few seeds.')
  expect(select('It took 3.5 h. 12 runs', '12 runs')).toBe('12 runs')
})

it('leads back to the second of the same words', () => {
  const text = 'The baseline is weak.\nTune the baseline is weak.'
  const quote = select(text, 'baseline', 1)
  expect(quote).toBe('the baseline')
  const marked = segmentsOf(text, [{ id: 1, quote }]).find(
    s => s.points.length > 0
  )
  expect(marked?.from).toBe(text.indexOf('the baseline'))
})

it('widens forward where a paragraph starts with the same words', () => {
  const text = 'Why so?\nWhy so many?'
  expect(passageOf(text, 8, 14)).toBe('Why so many?')
})

it('cuts a text into pieces that make the text again', () => {
  const text = 'one two three four'
  const pieces = segmentsOf(text, [
    { id: 1, quote: 'two three' },
    { id: 2, quote: 'three four' },
    { id: 3, quote: 'gone' },
    { id: 4, quote: null },
  ])
  expect(pieces.map(p => p.text).join('')).toBe(text)
  expect(pieces.find(p => p.text === 'three')?.points).toEqual([2, 1])
})

it('reads only what the reviewer numbered', () => {
  const text = [
    'Strengths:',
    '1. Clear.',
    '2. Useful.',
    '',
    'Weaknesses',
    'W1: No ablation',
    'of the budget.',
    'W2: Few seeds.',
    '',
    'I am not sure about 3. In all it is fine.',
  ].join('\n')
  expect(numberedItems(text)).toEqual([
    { text: 'Clear.', isPraise: true },
    { text: 'Useful.', isPraise: true },
    { text: 'No ablation\nof the budget.', isPraise: false },
    { text: 'Few seeds.', isPraise: false },
  ])
  expect(numberedItems('Prose. More.\n\n1. Alone')).toEqual([])
})

it('ends the last item where the ratings begin', () => {
  const text = [
    'Questions:',
    '1. Why so few seeds?',
    '2. Is the size fixed?',
    'Presentation of it is brief.',
    'Rating: 5: marginally above',
    'Confidence: 3',
  ].join('\n')
  expect(numberedItems(text).at(-1)?.text).toBe(
    'Is the size fixed?\nPresentation of it is brief.'
  )
})

it('knows the headings of OpenReview without an empty line before them', () => {
  const text = [
    'Contribution: 2 fair',
    'Strengths:',
    '1. Learned end to end.',
    '2. Clear ablations.',
    'Weaknesses:',
    '1. Different sizes.',
    '2. Few agents.',
  ].join('\n')
  const asked = numberedItems(text).filter(item => !item.isPraise)
  expect(asked.map(item => item.text)).toEqual([
    'Different sizes.',
    'Few agents.',
  ])
})

it('knows AoE', () => {
  const at = momentOf({ day: '2026-12-01', time: '23:59' }, 'aoe')
  expect(new Date(at).toISOString()).toBe('2026-12-02T11:59:00.000Z')
  expect(aoeText(at)).toBe('Dec 1 23:59 AoE')
})

it('reads a deadline as it is written', () => {
  const today = '2026-12-28'
  const read = (text: string) => {
    const due = readDue(text, today)
    return due && `${due.day} ${due.time}${due.isAoe ? ' AoE' : ''}`
  }
  expect(read('Dec 30 04:00')).toBe('2026-12-30 04:00')
  expect(read('dec 30, 4:00 aoe')).toBe('2026-12-30 04:00 AoE')
  expect(read('Fri 5:30 pm')).toBe('2027-01-01 17:30')
  expect(read('2027-01-05 23:59')).toBe('2027-01-05 23:59')
  expect(read('Jan 5')).toBe('2027-01-05 23:59')
  for (const odd of ['', '04:00', 'Dec 30 0', 'Dec 30 25:00', 'Dec 30 04:'])
    expect(read(odd)).toBeNull()
  // What a field begins with leads back to the same moment, late ones too.
  for (const at of [new Date(2026, 11, 20, 4), new Date(2027, 0, 5, 23, 59)]) {
    const typed = readDue(dueTyped(at.getTime(), today), today)
    expect(typed && momentOf(typed, 'mine')).toBe(at.getTime())
  }
  const now = new Date(2026, 11, 28).getTime()
  expect(dueText(new Date(2026, 11, 30, 4).getTime(), now)).toBe('Wed 04:00')
})

it('reads a day of something that has been as the last one', () => {
  const today = '2026-12-28' // a Monday
  const day = (text: string) => readDue(text, today, true)?.day
  expect(day('dec 5')).toBe('2026-12-05')
  expect(day('Mar 3 23:59')).toBe('2026-03-03')
  expect(day('dec 30')).toBe('2025-12-30')
  expect(day('dec 28')).toBe(today)
  expect(day('fri')).toBe('2026-12-25')
  expect(day('30')).toBe('2026-11-30')
  expect(readDue('feb 29', '2027-12-28', true)?.day).toBe('2024-02-29')
  expect(day('Jan 5, 2027')).toBe('2027-01-05') // said
  expect(readDue('dec 5', today)?.day).toBe('2027-12-05')
})

it('finds the review a text belongs to', () => {
  const who = (reviewer: string, score: number | null = null) => ({
    reviewer,
    score,
    isMeta: reviewer === 'AC',
  })
  const missing = [
    { id: 1, ...who('Reviewer 1', 6) },
    { id: 2, ...who('Reviewer 2', 3) },
  ]
  const of = (...names: string[]) =>
    matchTexts(
      names.map(name => who(name)),
      missing
    )
  expect(of('reviewer #2', 'Reviewer 1', 'AC')).toEqual([2, 1, null])
  expect(of('Reviewer xY3k', 'Reviewer 1')).toEqual([2, 1])
  // Of other names by their scores, and none is taken twice.
  const pasted = [who('Zq1', 3), who('Zq2', 6), who('Zq3', 6)]
  expect(matchTexts(pasted, missing)).toEqual([2, 1, null])
})

it('reads numbers', () => {
  expect(['', '4,5', '-2', 'x'].map(x => readNumber(x))).toEqual([
    null,
    4.5,
    -2,
    undefined,
  ])
  expect(readNumber('2.5', true)).toBeUndefined()
})

it('says of each plan whether it still is one', () => {
  const t = i18n.t.bind(i18n)
  const line = (id: number, detail: string) => ({
    id,
    date: '2026-12-28',
    what: 'Planned',
    detail,
    decision: '',
  })
  const events = [line(1, 'Neuro Letters'), line(2, 'Second Journal')]
  const texts = (s: { plannedFor: string | null; next: null | object }) =>
    events.map(e => planText(e, events, s as Submission, t))
  const was = 'Was planned for Neuro Letters'
  expect(texts({ plannedFor: 'Second Journal', next: null })).toEqual([
    was,
    'Planned for Second Journal',
  ])
  // Its project has another name now.
  expect(texts({ plannedFor: 'Brain', next: null })[1]).toBe(
    'Planned for Brain'
  )
  expect(texts({ plannedFor: null, next: null })).toEqual([
    was,
    'Was planned for Second Journal',
  ])
  expect(texts({ plannedFor: null, next: {} })[1]).toBe(
    'Planned for Second Journal'
  )
})

it('says a step with its detail in words', () => {
  const t = i18n.t.bind(i18n)
  const text = (what: string, detail: string, decision = '', round = '') =>
    eventText(
      { id: 1, date: '2026-12-28', what, detail, decision },
      'Journal',
      t,
      round
    ).replaceAll('\u00a0', ' ') // which keeps a day and its hour together
  const at = '2031-01-05 04:00'
  expect(text('RevisionAsked', at, 'Major revision')).toBe(
    'Major revision, response letter due Jan 5, 2031 04:00'
  )
  expect(text('Accepted', '', 'Accept as extended abstract')).toBe(
    'Accept as extended abstract'
  )
  expect(text('RevisionAsked', '')).toBe('Revision asked for')
  expect(text('RevisionSent', 'R1')).toBe('Response letter sent, R1')
  expect(text('DueAt', at)).toBe('Due date set to Jan 5, 2031 04:00')
  expect(text('DueAt', '', '', 'R1')).toBe('Due date taken off, in R1')
  expect(text('Coauthor', 'yes')).toBe('A coauthor has it')
  expect(text('Coauthor', 'no')).toBe('Taken back from the coauthor')
  expect(text('ScoreChanged', 'Reviewer 2: 4 to 5')).toBe('Reviewer 2: 4 to 5')
  expect(text('Odd', 'x')).toBe('Updated')
  const reviews = { id: 1, date: '', what: 'ReviewsOut', detail: at }
  expect(eventText({ ...reviews, decision: '' }, 'Conference', t)).toBe(
    'Reviews out, rebuttal due Jan\u00a05,\u00a02031\u00a004:00'
  )
})

it('puts points in a new order', () => {
  expect(movedBy([1, 2, 3], 3, -1)).toEqual([1, 3, 2])
  expect(movedBy([1, 2, 3], 1, -1)).toBeNull()
  expect(movedTo([1, 2, 3], 1, 3, true)).toEqual([2, 3, 1])
  const all = [1, 2, 3, 4].map(id => ({ id }) as ReviewPoint)
  expect(reordered(all, [4, 2])).toEqual([1, 4, 3, 2])
})

const point = (id: number, change: Partial<ReviewPoint>): ReviewPoint => ({
  id,
  reviewId: 1,
  title: '',
  quote: `passage ${id}`,
  state: 'ToDo',
  reply: '',
  sameAs: null,
  run: null,
  taskId: null,
  from: null,
  ...change,
})

it('copies replies by reviewer, an answer given twice only once to one', () => {
  const reviews = [1, 2].map(
    id => ({ id, reviewer: `Reviewer ${id}` }) as Review
  )
  const points = [
    point(1, { title: 'Seeds', reply: 'Five now.' }),
    point(2, { sameAs: 1 }),
    point(3, { reviewId: 2, sameAs: 1, quote: 'two\nlines' }),
    point(4, { reviewId: 2 }),
    point(5, { reviewId: null, reply: 'Old venue.' }),
    point(6, { reviewId: null, quote: null, title: 'All', reply: 'Hi.' }),
  ]
  // In whatever language the interface is, reviewers read English.
  const t = ((key: string) => `在屏幕上 ${key}`) as never
  const groups = replyGroups(reviews, points, points, t)
  expect(groups.map(g => g.review)).toEqual([1, 2, null, 'earlier'])
  expect(groups.slice(0, 2).map(toMarkdown)).toEqual([
    '**Seeds**\n\n> passage 1\n\nFive now.\n\n> passage 2\n\nPlease see the reply to “Seeds”.',
    '> two\n> lines\n\nFive now.',
  ])
  const all = allToMarkdown(groups)
  expect(all).toContain('## To all reviewers\n')
  expect(all).toContain('## To an earlier review\n')
  expect(all + toHtml(groups, true)).not.toContain('在屏幕上')
})
