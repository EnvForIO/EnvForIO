import { describe, expect, it } from 'vitest'
import {
  calendarRange,
  fitting,
  inTwoLines,
  rangeTitle,
  shiftAnchor,
  weekRows,
} from './calendar-range'

describe('calendarRange', () => {
  it('month view shows whole Monday-first weeks', () => {
    // November 2026 starts on a Sunday and ends on a Monday.
    const r = calendarRange('month', '2026-11-19')
    expect(r.from).toBe('2026-10-26')
    expect(r.to).toBe('2026-12-06')
    expect(r.weeks).toHaveLength(6)
    expect(r.weeks.every(week => week.length === 7)).toBe(true)
  })

  it('week view is the week around the anchor', () => {
    const r = calendarRange('week', '2026-11-19')
    expect(r.weeks).toEqual([
      [
        '2026-11-16',
        '2026-11-17',
        '2026-11-18',
        '2026-11-19',
        '2026-11-20',
        '2026-11-21',
        '2026-11-22',
      ],
    ])
  })

  it('five weeks start with the one of the anchor', () => {
    const r = calendarRange('weeks', '2026-12-31')
    expect([r.from, r.to]).toEqual(['2026-12-28', '2027-01-31'])
    expect(r.weeks).toHaveLength(5)
    expect(shiftAnchor('weeks', '2026-12-31', 1)).toBe('2027-01-07')
  })

  it('names the months on screen', () => {
    expect(rangeTitle('month', '2026-12-31')).toBe('December 2026')
    expect(rangeTitle('weeks', '2026-12-31')).toBe('Dec 2026 to Jan 2027')
    expect(rangeTitle('week', '2026-11-19')).toBe('November 2026')
    expect(rangeTitle('week', '2026-12-01')).toBe('Nov to Dec 2026')
  })

  it('gives a fuller week more height, up to a point', () => {
    expect(weekRows([0, 5, 40])).toBe(
      'minmax(5.5rem, 4fr) minmax(5.5rem, 6fr) minmax(5.5rem, 9fr)'
    )
  })

  it('shifting moves by a month or a week', () => {
    expect(shiftAnchor('month', '2026-12-31', 1)).toBe('2027-01-01')
    expect(shiftAnchor('month', '2026-03-31', -1)).toBe('2026-02-01')
    expect(shiftAnchor('week', '2026-11-19', -1)).toBe('2026-11-12')
  })
})

describe('inTwoLines', () => {
  it('gives the second lines there are first to titles that are then whole', () => {
    const titles = [
      'far too long for two lines',
      'short',
      'a long title',
      'one more long',
    ]
    expect(inTwoLines(titles, 10, 1)).toEqual([false, false, true, false])
    expect(inTwoLines(titles, 10, 3)).toEqual([true, false, true, true])
    expect(inTwoLines(titles, 10, 0)).toEqual([false, false, false, false])
    expect(inTwoLines(['高等数学讲座'], 10, 1)).toEqual([true])
  })
})

describe('fitting', () => {
  it('shows all, or leaves a line for the rest', () => {
    expect(fitting(3, 70, 22, 2)).toBe(3)
    expect(fitting(4, 70, 22, 2)).toBe(2)
    expect(fitting(4, 10, 22, 2)).toBe(0)
  })
})
