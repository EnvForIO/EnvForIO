import { describe, expect, it } from 'vitest'
import {
  draftFrom,
  filled,
  missingIn,
  sentOnOf,
  toNew,
  type Draft,
} from './draft'
import { ownDate, paper, TODAY } from './made-up'
import { hostOf, sitesOf, webAddress } from './open-site'
import type { Submission, VenueKind } from '@/lib/tauri-bindings'
import { canGoElsewhere, deedsFor, lookOn, newsFor, usualLook } from './steps'

describe('what can come next', () => {
  it('fits the venue and the stage', () => {
    const conference = paper({ kind: 'Conference', stage: 'ReplySent' })
    expect(newsFor(conference)).not.toContain('WithEditor')
    expect(newsFor(paper({ stage: 'WithEditor' }))[0]).toBe('InReview')
    for (const s of [conference, paper({ outcome: 'Accepted' })])
      expect(newsFor(s)).not.toContain(s.outcome ?? s.stage)
  })
  it('starts over after each revision, for any number of rounds', () => {
    for (const kind of ['Journal', 'Conference'] as const)
      for (const round of [1, 2, 3, 4]) {
        const at = (stage: Submission['stage']) =>
          newsFor(paper({ kind, stage, round }))
        expect(at('RevisionSent')).toEqual(
          expect.arrayContaining(['InReview', 'ReviewsOut', 'RevisionAsked'])
        )
        expect(at('InReview')).toEqual(
          expect.arrayContaining(['ReviewsOut', 'RevisionAsked', 'Accepted'])
        )
        expect(at('ReviewsOut')).toContain('RevisionAsked')
        expect(at('Revision')).toEqual(['Accepted', 'Rejected', 'Withdrawn'])
        expect(deedsFor(paper({ kind, round, needs: 'Revise' }))[0]).toBe(
          'RevisionSent'
        )
      }
  })
  it('is one click for what the user did', () => {
    expect(deedsFor(paper({ needs: 'Revise' }))).toEqual([
      'RevisionSent',
      'GiveCoauthor',
    ])
    expect(deedsFor(paper({ needs: 'Reply', withCoauthor: true }))).toEqual([
      'ReplySent',
      'TakeBack',
    ])
    expect(deedsFor(paper())).toEqual(['WroteToEditor'])
    // Its date was typed, though the asking was never noted.
    const letter = ownDate({ kind: 'Revise', name: '' })
    expect(deedsFor(paper({ dates: [letter] }))).toEqual([
      'RevisionSent',
      'WroteToEditor',
    ])
  })
  it('goes elsewhere once, after a rejection', () => {
    const rejected = paper({ outcome: 'Rejected' })
    const next = { id: 2, venue: 'ICLR 2027', outcome: null }
    expect(canGoElsewhere(rejected)).toBe(true)
    expect(canGoElsewhere({ ...rejected, next })).toBe(false)
    expect(canGoElsewhere(paper())).toBe(false)
  })
  it('looks again tomorrow on the venue’s day, and while it is late', () => {
    const after = (day: string, more: Partial<Submission>) =>
      usualLook(paper({ kind: 'Conference', ...more }), day)
    const one = { decisionFrom: '2027-01-22' }
    expect(after('2027-01-21', one)).toBe('none')
    expect(after('2027-01-22', one)).toBe('tomorrow')
    expect(lookOn('tomorrow', '2027-01-22')).toBe('2027-01-23')
    expect(after('2027-01-29', one)).toBe('tomorrow')
    expect(after('2027-01-30', one)).toBe('twoWeeks')
    const range = { ...one, decisionTo: '2027-02-20' }
    expect(after('2027-02-03', range)).toBe('twoWeeks')
    expect(after('2027-02-20', range)).toBe('tomorrow')
    const reviews = { reviewsOn: '2027-01-05', decisionFrom: '2027-02-20' }
    expect(after('2027-01-05', reviews)).toBe('tomorrow')
    expect(after('2027-01-05', { ...reviews, stage: 'ReviewsOut' })).toBe(
      'none'
    )
  })
  it('needs no look before a day the venue has named', () => {
    expect(usualLook(paper({ decisionFrom: '2027-01-22' }), TODAY)).toBe('none')
    expect(usualLook(paper({ decisionFrom: '2026-01-22' }), TODAY)).toBe(
      'twoWeeks'
    )
  })
})

it('opens web addresses only', () => {
  expect(webAddress('openreview.net/group?id=x')).toBe(
    'https://openreview.net/group?id=x'
  )
  expect(webAddress('file:///c:/x')).toBeNull()
  expect(webAddress('javascript:alert(1)')).toBeNull()
  expect(webAddress('')).toBeNull()
  expect(hostOf('https://www.editorial.example/a')).toBe('editorial.example')
})

it('asks about the papers of a site that still wait', () => {
  const sites = sitesOf([
    paper({ id: 1, site: 'https://a.example/' }),
    paper({ id: 2, site: 'https://a.example', outcome: 'Accepted' }),
    paper({ id: 3, site: 'https://b.example', venue: 'IEEE T-RO' }),
    paper({ id: 4 }),
  ])
  expect(sites.map(s => [s.venues, s.waiting])).toEqual([
    [['IEEE RA-L'], [1]],
    [['IEEE T-RO'], [3]],
  ])
})

describe('a new submission', () => {
  it('was sent today, unless it goes on from another', () => {
    const empty = draftFrom({}, undefined)
    expect(sentOnOf(empty, 'Conference', TODAY)).toBe(TODAY)
    const rejected = paper({ id: 7, title: 'Slice-wise', author: 'Last' })
    const draft = draftFrom({ previousId: 7 }, rejected)
    expect(draft).toMatchObject({
      title: 'Slice-wise',
      author: 'Last',
      previousId: 7,
      sentOn: null,
    })
    expect(
      missingIn({ ...draft, venue: 'ICLR 2027' }, 'Conference', TODAY)
    ).toBe('sentOn')
  })

  it('was not sent today when it is under way, unless the user says so', () => {
    const draft = draftFrom({ title: 'A', venue: 'RA-L' }, undefined)
    const day = (more: Partial<Draft>) =>
      sentOnOf({ ...draft, ...more }, 'Journal', TODAY)
    for (const more of [{ round: 2 }, { isWithMe: true }, { due: 1 }]) {
      expect(day(more)).toBeNull()
      expect(missingIn({ ...draft, ...more }, 'Journal', TODAY)).toBe(
        'firstSentOn'
      )
      expect(day({ ...more, sentOn: TODAY })).toBe(TODAY)
    }
    expect(day({ round: 0, isWithMe: false, due: 1 })).toBe(TODAY)
  })

  it('takes what the venue tells until the user says otherwise', () => {
    const guess = {
      kind: 'Journal',
      publisher: 'IEEE',
      site: 'https://a.example',
    } as const
    const draft = draftFrom({ title: ' A ', venue: 'RA-L' }, undefined)
    expect(toNew({ ...draft, sentOn: TODAY }, guess)).toMatchObject({
      title: 'A',
      kind: 'Journal',
      publisher: 'IEEE',
    })
    expect(filled({ ...draft, publisher: '' }, guess).publisher).toBe('')
    expect(filled(draft, null).kind).toBe('Conference')
  })

  it('takes along what is known of a paper on its way', () => {
    const due = new Date(2027, 0, 30, 4).getTime()
    const draft = {
      ...draftFrom({ title: 'A', venue: 'ICLR' }, undefined),
      due,
      decisionOn: '2027-02-20',
      round: 2,
    }
    const saved = (more: Partial<Draft>, kind: VenueKind) =>
      toNew({ ...draft, ...more, sentOn: TODAY, kind }, null)
    const date = { name: '', day: '2027-01-30', dueAt: due, doneOn: null }
    // Only what its kind of venue has; a date for the letter says who has it.
    expect(saved({}, 'Journal')).toMatchObject({
      round: 2,
      decisionOn: [null, null],
      dates: [{ kind: 'Revise', ...date }],
      toRevise: true,
    })
    expect(saved({}, 'Conference')).toMatchObject({
      decisionOn: ['2027-02-20', null],
      dates: [{ kind: 'Reply', ...date }],
      toRevise: false,
    })
    // What the user says goes first.
    expect(saved({ isWithMe: false }, 'Journal').toRevise).toBe(false)
    expect(saved({ isWithMe: true }, 'Conference')).toMatchObject({
      dates: [{ kind: 'Revise' }],
      toRevise: true,
    })
    expect(saved({ due: null, round: 0 }, 'Journal')).toMatchObject({
      dates: [],
      toRevise: false,
    })
    expect(
      missingIn(
        { ...draft, sentOn: TODAY, due: 'incomplete' },
        'Journal',
        TODAY
      )
    ).toBe('due')
  })
})
