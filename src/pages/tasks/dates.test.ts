import { describe, expect, it } from 'vitest'
import i18n from '@/i18n/config'
import {
  dateWith,
  daysTo,
  formatDate,
  nextWeekOf,
  parseDate,
  tomorrowOf,
} from './dates'

describe('dates', () => {
  it('reads and writes YYYY-MM-DD in local time', () => {
    expect(formatDate(parseDate('2026-03-01'))).toBe('2026-03-01')
  })

  it('counts and moves over a new year', () => {
    expect(daysTo('2027-01-02', '2026-12-28')).toBe(5)
    expect(daysTo('2026-12-20', '2026-12-28')).toBe(-8)
    expect(tomorrowOf('2026-12-31')).toBe('2027-01-01')
    expect(nextWeekOf('2026-12-31')).toBe('2027-01-04')
  })

  it('says what a date is for', () => {
    const say = (what: 'due' | 'doOn', date: string) =>
      dateWith(i18n.t, what, date, '2026-12-28')
    expect(say('due', '2026-12-28')).toBe('Due today')
    expect(say('doOn', '2026-12-29')).toBe('Do tomorrow')
    expect(say('due', '2026-12-27')).toBe('Due yesterday')
    expect(say('due', '2027-01-12')).toBe('Due Jan 12')
    expect(say('doOn', '2027-01-12')).toBe('Do on Jan 12')
  })
})
