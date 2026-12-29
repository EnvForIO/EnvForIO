import { describe, expect, it } from 'vitest'
import i18n from '@/i18n/config'
import type { Submission } from '@/lib/tauri-bindings'
import { ownDate, paper, TODAY } from './list/made-up'
import {
  allText,
  decisionDay,
  isQuiet,
  isYourTurn,
  nextDate,
  nextText,
  notedText,
  roleText,
  roundNames,
  roundText,
  statusText,
  venueDay,
} from './words'

const t = i18n.t.bind(i18n)
const at = (month: number, day: number, hour = 23, minute = 59) =>
  new Date(2026, month - 1, day, hour, minute).getTime()
const NOW = at(11, 29, 12, 0)
const status = (is: Partial<Submission>) => statusText(paper(is), TODAY, t)
const next = (is: Partial<Submission>) => nextText(paper(is), TODAY, t, NOW)

describe('where it is', () => {
  it('counts the days since it came there, not since the last look', () => {
    expect(status({})).toBe('In review, 12 days')
    expect(status({ stageSince: '2026-11-28' })).toBe('In review, 1 day')
    expect(status({ stage: 'WithEditor', stageSince: TODAY })).toBe(
      'With the editor'
    )
  })

  it('says how many reviews are in', () => {
    expect(status({ reviewsIn: 2, reviewsOf: 3 })).toBe(
      '2 of 3 reviews in, 12 days'
    )
  })

  it('does not count from the first submission of a later round', () => {
    const added = {
      submittedOn: '2026-02-01',
      round: 2,
      kind: 'Journal',
    } as const
    const today = '2026-11-29'
    const unknown = paper({ ...added, stageSince: '2026-02-01' })
    expect(statusText(unknown, today, t)).toBe('In review, R2')
    expect(isQuiet(unknown, today)).toBe(false)
    const known = paper({ ...added, stageSince: '2026-03-01' })
    expect(isQuiet(known, today)).toBe(true)
  })
  it('names the rounds, and says what "R2" means', () => {
    const { label, names } = roundNames('Journal', t, 11)
    expect(label).toBe('Version the journal has')
    expect(names.slice(0, 3)).toEqual([
      'First submission',
      'R1, first revision',
      'R2, second revision',
    ])
    expect(names[11]).toBe('R11')
    expect(roundNames('Conference', t).names).toHaveLength(10)
    const about = (more: Partial<Submission>) => roundText(paper(more), t)
    expect(about({ round: 2 })).toBe('The second revision is at the journal')
    expect(about({ round: 2, stage: 'Revision' })).toBe(
      'They answered the second revision'
    )
    expect(about({ round: 0 })).toBeNull()
  })
  it('does not count where nobody waits', () => {
    expect(status({ stage: 'ReviewsOut' })).toBe('Reviews out')
    expect(status({ stage: 'ReplySent' })).toBe('Reply sent')
    expect(status({ stage: 'ReplySent', kind: 'Conference' })).toBe(
      'Rebuttal sent'
    )
    expect(status({ stage: 'Decided', outcome: 'Accepted' })).toBe('Accepted')
    expect(status({ stage: 'RevisionSent', round: 2 })).toBe(
      'Response letter sent, R2, 12 days'
    )
  })

  it('is what the user noted', () => {
    expect(notedText(paper(), TODAY, t)).toBe('As you noted Nov 16')
  })
})

describe('a journal without news', () => {
  const long = { stageSince: '2026-08-31' } // 90 days
  it('is quiet after 90 days', () => {
    expect(isQuiet(paper(long), TODAY)).toBe(true)
    expect(isQuiet(paper({ stageSince: '2026-09-01' }), TODAY)).toBe(false)
  })
  it('is left alone for a month after a letter to the editor', () => {
    const wrote = (wroteEditorOn: string) =>
      isQuiet(paper({ ...long, wroteEditorOn }), TODAY)
    expect(wrote('2026-10-30')).toBe(false)
    expect(wrote('2026-10-29')).toBe(true)
  })
  it('is not said of conferences, or of what is decided or the user has', () => {
    expect(isQuiet(paper({ ...long, kind: 'Conference' }), TODAY)).toBe(false)
    expect(isQuiet(paper({ ...long, outcome: 'Rejected' }), TODAY)).toBe(false)
    expect(isQuiet(paper({ ...long, needs: 'Revise' }), TODAY)).toBe(false)
  })
})

describe('what is next', () => {
  it('ends the evening before a deadline at night', () => {
    expect(
      next({
        needs: 'Reply',
        dueAt: at(12, 1, 4, 0),
        finishOn: '2026-11-30',
      })
    ).toMatchObject({
      text: 'Reply due Tue 04:00, finish tomorrow',
      urgency: 'soon',
    })
    expect(
      next({
        needs: 'Reply',
        dueAt: at(12, 3, 4, 0),
        finishOn: '2026-12-02',
      })?.text
    ).toBe('Reply due Thu 04:00, finish Wed')
    // Far off too: the day alone would be a day too much.
    expect(
      next({
        needs: 'Revise',
        dueAt: at(12, 20, 4, 0),
        finishOn: '2026-12-19',
      })?.text
    ).toBe('Response letter due Dec 20 04:00, finish Dec 19')
  })

  it('leaves the hour out where it does not matter', () => {
    const is = { needs: 'SendFinal', finishOn: '2026-12-12' } as const
    expect(next({ ...is, dueAt: at(12, 12) })).toMatchObject({
      text: 'Final files due Dec 12',
      urgency: null,
    })
  })

  it('says what is late', () => {
    expect(
      next({ needs: 'Revise', dueAt: at(11, 20), finishOn: '2026-11-20' })
    ).toMatchObject({ text: 'Response letter was due Nov 20', urgency: 'late' })
    // Today, but earlier.
    expect(
      next({ needs: 'Reply', dueAt: at(11, 29, 9, 0), finishOn: TODAY })
    ).toMatchObject({ text: 'Reply was due today 09:00', urgency: 'late' })
  })

  it('asks for a reply date that is missing', () => {
    expect(next({ needs: 'Reply' })).toMatchObject({
      text: 'Reply due, set the date',
      urgency: 'soon',
    })
    expect(next({ needs: 'ChooseNext' })?.text).toBe('Choose where next')
    expect(next({})).toBeNull()
  })

  it('keeps the date while a coauthor does it', () => {
    expect(
      next({
        needs: 'Reply',
        withCoauthor: true,
        dueAt: at(12, 3, 4, 0),
        finishOn: '2026-12-02',
      })
    ).toMatchObject({
      text: 'Coauthor: reply due Thu 04:00, finish Wed',
      urgency: null,
    })
  })
})

it('says who the user is on it', () => {
  expect(roleText(paper({ isCorresponding: true }), t)).toBe(
    'first author, corresponding'
  )
  expect(roleText(paper({ author: 'Middle' }), t)).toBe('coauthor')
})

it('says when the venue decides', () => {
  const day = (decisionFrom: string, decisionTo: string | null = null) =>
    decisionDay(paper({ decisionFrom, decisionTo }), TODAY)
  expect(day('2026-12-21', '2026-12-22')).toBe('Dec 21 to Dec 22')
  expect(day('2026-12-21')).toBe('Dec 21')
  expect(
    venueDay(
      paper({ reviewsOn: '2026-11-24', decisionFrom: '2027-01-22' }),
      TODAY
    )
  ).toBe('2027-01-22')
})

describe('rounds and decisions', () => {
  it('says the decision while the revision is written, and its round', () => {
    const is = { stage: 'Revision', needs: 'Revise' } as const
    expect(status(is)).toBe('Revision asked for')
    expect(status({ ...is, decision: 'Major revision' })).toBe('Major revision')
    expect(status({ ...is, decision: 'Minor revision', round: 1 })).toBe(
      'Minor revision, R1'
    )
    expect(status({ round: 1, decision: 'Major revision' })).toBe(
      'In review, R1, 12 days'
    )
  })
  it('says how it was accepted or turned down', () => {
    const end = (outcome: 'Accepted' | 'Rejected', decision: string) =>
      status({ stage: 'Decided', outcome, decision })
    expect(end('Accepted', 'Oral')).toBe('Accepted, oral')
    expect(end('Accepted', 'Accept')).toBe('Accepted')
    expect(end('Rejected', 'Desk reject')).toBe('Desk reject')
    // Of the round before.
    expect(end('Accepted', 'Minor revision')).toBe('Accepted')
  })
})

describe('dates of the user’s own', () => {
  const rebuttal = ownDate({ kind: 'Reply', name: '', day: '2027-01-30' })
  const conference = { kind: 'Conference' } as const

  it('are said when nothing is needed', () => {
    expect(next({ ...conference, dates: [rebuttal] })).toMatchObject({
      text: 'Rebuttal due Jan 30',
      urgency: null,
    })
    expect(next({ dates: [ownDate()] })).toMatchObject({
      text: 'Copyright form by Wed',
      urgency: 'soon',
    })
    const own = (name: string) =>
      next({ dates: [ownDate({ name, day: '2027-01-12' })] })?.text
    expect(own('Response letter due')).toBe('Response letter due Jan 12')
    expect(own('Presentation')).toBe('Presentation Jan 12')
  })

  it('keep their day in sight under a long name', () => {
    const name = 'Signed copyright transfer form of the publisher'
    const s = paper({
      needs: 'SendFinal',
      dueAt: at(12, 20),
      finishOn: '2026-12-20',
      dates: [ownDate({ name })],
    })
    expect(nextText(s, TODAY, t, NOW)?.text).toBe(
      'Signed copyright transfer fo… by Wed'
    )
    expect(allText(s, TODAY, t, NOW)).toBe(
      `${name} by Wed\nFinal files due Dec 20`
    )
  })

  it('are over with their day where something only happens', () => {
    const talk = ownDate({ name: 'Presentation', day: '2026-11-28' })
    expect(next({ dates: [talk] })).toBeNull()
    expect(isYourTurn(paper({ dates: [talk] }), TODAY)).toBe(false)
  })

  it('can be late, and end at night', () => {
    const reply = ownDate({ name: 'Response letter due', day: '2026-11-20' })
    expect(next({ dates: [reply] })?.text).toBe(
      'Response letter was due Nov 20'
    )
    expect(next({ dates: [ownDate({ day: '2026-11-28' })] })).toMatchObject({
      text: 'Copyright form was due yesterday',
      urgency: 'late',
    })
    expect(next({ dates: [ownDate({ day: TODAY })] })?.urgency).toBe('soon')
    const letter = ownDate({ kind: 'Revise', name: '', day: '2026-11-20' })
    expect(next({ dates: [letter] })?.text).toBe(
      'Response letter was due Nov 20'
    )
    const night = ownDate({
      ...rebuttal,
      day: '2026-12-03',
      dueAt: at(12, 3, 4, 0),
      finishOn: '2026-12-02',
    })
    expect(next({ ...conference, dates: [night] })?.text).toBe(
      'Rebuttal due Thu 04:00, finish Wed'
    )
  })

  it('come before what is needed when they are sooner', () => {
    const final = {
      needs: 'SendFinal',
      dueAt: at(12, 20),
      finishOn: '2026-12-20',
    } as const
    const form = ownDate({ day: '2026-12-15' })
    expect(next({ ...final, dates: [form] })?.text).toBe(
      'Copyright form by Dec 15'
    )
    const late = ownDate({ day: '2026-12-28' })
    expect(next({ ...final, dates: [late] })?.text).toBe(
      'Final files due Dec 20'
    )
    // Without a date a reply is wanted at once.
    expect(next({ needs: 'Reply', dates: [form] })?.text).toBe(
      'Reply due, set the date'
    )
    // What a coauthor does first does not hide what the user has to do.
    const shared = { needs: 'Reply', dueAt: at(12, 1), withCoauthor: true }
    expect(next({ ...shared, needs: 'Reply', dates: [ownDate()] })?.text).toBe(
      'Copyright form by Wed'
    )
  })

  it('say nothing once done, or once the paper is no longer there', () => {
    expect(next({ dates: [ownDate({ doneOn: TODAY })] })).toBeNull()
    const gone = paper({ outcome: 'Withdrawn', dates: [ownDate()] })
    expect(nextDate(gone, NOW)).toBeNull()
    expect(isYourTurn(gone, TODAY)).toBe(false)
  })

  it('are the user’s turn within a week', () => {
    const turn = (day: string) =>
      isYourTurn(paper({ dates: [ownDate({ day })] }), TODAY)
    expect(turn('2026-12-06')).toBe(true)
    expect(turn('2026-12-07')).toBe(false)
    expect(turn('2026-11-01')).toBe(true)
  })
})
