import { describe, expect, it } from 'vitest'
import { readTitle } from './read-title'

const TODAY = '2026-12-28' // a Monday
const read = (text: string, keep?: string[]) => readTitle(text, TODAY, { keep })

describe('readTitle', () => {
  it('reads a day at the end', () => {
    const doOn = (text: string) => [read(text).title, read(text).doOn]
    expect(doOn('call Ann tomorrow')).toEqual(['call Ann', '2026-12-29'])
    expect(doOn('call Ann fri')).toEqual(['call Ann', '2027-01-01'])
    expect(doOn('call Ann on Friday')).toEqual(['call Ann', '2027-01-01'])
    expect(doOn('call Ann mon')).toEqual(['call Ann', '2027-01-04'])
    expect(doOn('call Ann jan 15')).toEqual(['call Ann', '2027-01-15'])
    expect(doOn('call Ann 15th January')).toEqual(['call Ann', '2027-01-15'])
    expect(doOn('call Ann dec 30')).toEqual(['call Ann', '2026-12-30'])
    expect(doOn('call Ann dec 3')).toEqual(['call Ann', '2027-12-03'])
    expect(doOn('book room may 5')).toEqual(['book room', '2027-05-05'])
  })

  it('reads a deadline, and an estimate on either side', () => {
    expect(read('send draft due fri')).toMatchObject({
      title: 'send draft',
      due: '2027-01-01',
      doOn: null,
    })
    expect(read('send draft by jan 15 1h30m')).toMatchObject({
      title: 'send draft',
      due: '2027-01-15',
      estimate: '1h30m',
    })
    expect(read('14:00 plot figures 2h tomorrow')).toMatchObject({
      title: '14:00 plot figures',
      doOn: '2026-12-29',
      estimate: '2h',
    })
  })

  it('leaves alone what only looks like it', () => {
    for (const title of [
      'tomorrow',
      'fri',
      'slides for tomorrow',
      'offers of Black Friday',
      'water plants every fri',
      'run it for 2h',
      'image of the sun',
      'read the paper by Sun',
      'check feb 30',
      'compare jan 2025',
      'friday report',
      'train on 100m rows',
      'sample at 10m',
      'fix the monitor',
    ]) {
      expect(read(title), title).toMatchObject({
        title,
        doOn: null,
        due: null,
        estimate: null,
      })
    }
  })

  it('keeps in the title what the user put back', () => {
    expect(read('meet Mon', ['Mon']).title).toBe('meet Mon')
    expect(read('meet 2h fri', ['fri'])).toMatchObject({
      title: 'meet 2h fri',
      estimate: null,
    })
  })
})
