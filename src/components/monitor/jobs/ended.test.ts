import { describe, expect, it } from 'vitest'
import i18n from '@/i18n/config'
import { endedText, ranText, spanText } from './ended'

const MIN = 60_000
const start = new Date().setHours(1, 0, 0, 0)
const t = i18n.t.bind(i18n)

describe('an ended job', () => {
  it('says when it ended', () => {
    const job = {
      startedAt: start,
      lastSeenAt: start + 89 * MIN,
      endedAt: start + 90 * MIN,
    }
    expect(endedText(job, t)).toMatch(/^Ended \D*0?2:30/)
    expect(ranText(job, t)).toBe('1h 30m')
  })

  it('that was not followed to its end says when it was last seen', () => {
    const job = {
      startedAt: start,
      lastSeenAt: start + 60 * MIN,
      endedAt: null,
    }
    expect(endedText(job, t, true)).toMatch(/^Last seen \D*0?2:00/)
    expect(ranText(job, t)).toBe('over 1h 00m')
  })

  it('does not claim a time nobody saw', () => {
    const job = {
      startedAt: start,
      lastSeenAt: start + 60 * MIN,
      endedAt: start + 600 * MIN,
    }
    expect(endedText(job, t)).toMatch(/^Ended between .*2:00.* and .*11:00/)
    expect(ranText(job, t)).toBe('over 1h 00m')
  })

  it('under its day says the day only when it began on another', () => {
    const day = new Date(2026, 11, 20, 1).getTime()
    const at = (startedAt: number, seen: number, endedAt: number | null) =>
      spanText({ startedAt, lastSeenAt: seen, endedAt }, t)
    const end = day + 60 * MIN
    expect(at(day, end, end)).toBe('01:00 to 02:00, 1h 00m')
    expect(at(day - 120 * MIN, end, end)).toBe('Dec 19, 23:00 to 02:00, 3h 00m')
    expect(at(day, end, end + 60 * MIN)).toBe(
      'Started 01:00. Ended between 02:00 and 03:00, over 1h 00m'
    )
    expect(at(day, end, null)).toBe(
      'Started 01:00. Last seen 02:00, over 1h 00m'
    )
  })
})
