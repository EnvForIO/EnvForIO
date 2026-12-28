import { expect, it } from 'vitest'
import cases from '../../src-tauri/src/domain/duration_cases.json'
import { hoursText, readHours, readMinutes, stepMinutes } from './read-minutes'

it('reads and refuses what Rust does', () => {
  for (const [typed, minutes] of Object.entries(cases.accepted))
    expect([typed, readMinutes(typed)]).toEqual([typed, minutes])
  for (const typed of cases.refused)
    expect([typed, readMinutes(typed)]).toEqual([typed, null])
})

it('steps by quarters, never below one', () => {
  expect(stepMinutes('', 15)).toBe('30m')
  expect(stepMinutes('45m', 15)).toBe('1h')
  expect(stepMinutes('50m', 15)).toBe('1h')
  expect(stepMinutes('50m', -15)).toBe('45m')
  expect(stepMinutes('2h', -60)).toBe('1h')
  expect(stepMinutes('30m', -60)).toBe('15m')
  expect(stepMinutes('maybe', 15)).toBe('maybe')
})

it("reads a day's hours, a bare number as hours", () => {
  expect(['6', '6h', '7h 30m', '45m', '7.5', '24'].map(readHours)).toEqual([
    360, 360, 450, 45, 450, 1440,
  ])
  expect(['0', '0h', '0m'].map(readHours)).toEqual([0, 0, 0])
  expect(['', '25', '25h', 'x', '-1'].map(readHours)).toEqual(
    Array(5).fill(null)
  )
  expect([0, 360, 450].map(hoursText)).toEqual(['0h', '6h', '7h 30m'])
})
