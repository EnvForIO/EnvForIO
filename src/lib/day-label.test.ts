import { describe, expect, it } from 'vitest'
import {
  dayAndTime,
  dayRange,
  fullMoment,
  inText,
  moment,
  nextMonday,
  shortDay,
} from './day-label'

const TODAY = new Date(2026, 11, 28) // a Monday
const day = (y: number, m: number, d: number) => new Date(y, m - 1, d)

describe('day labels', () => {
  it('says near days in words and later ones as a date', () => {
    const at = (y: number, m: number, d: number) =>
      shortDay(day(y, m, d), TODAY)
    expect(at(2026, 12, 28)).toBe('Today')
    expect(at(2026, 12, 29)).toBe('Tomorrow')
    expect(at(2026, 12, 27)).toBe('Yesterday')
    expect(at(2027, 1, 3)).toBe('Sun')
    expect(at(2027, 1, 4)).toBe('Jan 4') // "Mon" could be today
    expect(at(2026, 12, 25)).toBe('Dec 25') // "Fri" would read as to come
  })

  it('writes the year only when the day is over half a year away', () => {
    expect(shortDay(day(2027, 1, 12), TODAY)).toBe('Jan 12')
    expect(shortDay(day(2027, 12, 1), TODAY)).toBe('Dec 1, 2027')
    // In this same year, but it could be taken for the one to come.
    expect(shortDay(day(2026, 1, 12), TODAY)).toBe('Jan 12, 2026')
  })

  it('writes times in 24 hours, with the day when it is not today', () => {
    const now = new Date(2026, 11, 28, 16, 0).getTime()
    const at = (d: number, h: number) =>
      new Date(2026, 11, d, h, 7, 42).getTime()
    expect(moment(at(28, 0), now)).toBe('00:07')
    expect(moment(at(27, 15), now)).toBe('Yesterday, 15:07')
    expect(moment(at(20, 15), now)).toBe('Dec 20, 15:07')
    expect(dayAndTime(at(28, 15), now)).toBe('Today, 15:07')
    expect(fullMoment(at(27, 15))).toBe('Sunday, December 27, 2026, 15:07')
  })

  it('writes a range with the year once, and only when it is far', () => {
    const range = (from: Date, to: Date) => dayRange(from, to, TODAY)
    expect(range(day(2026, 12, 28), day(2027, 1, 3))).toBe('Dec 28 to Jan 3')
    expect(range(day(2026, 1, 1), day(2026, 12, 31))).toBe(
      'Jan 1 to Dec 31, 2026'
    )
    expect(range(day(2025, 12, 29), day(2026, 1, 4))).toBe(
      'Dec 29, 2025 to Jan 4, 2026'
    )
  })

  it('begins small in the middle of a sentence, names of days aside', () => {
    expect(inText('Yesterday, 15:07')).toBe('yesterday, 15:07')
    expect(inText('Thu')).toBe('Thu')
    expect(inText('Dec 27')).toBe('Dec 27')
  })

  it('goes on to the next Monday, also from a Monday', () => {
    expect(nextMonday(TODAY)).toEqual(day(2027, 1, 4))
    expect(nextMonday(day(2027, 1, 3))).toEqual(day(2027, 1, 4))
  })
})
