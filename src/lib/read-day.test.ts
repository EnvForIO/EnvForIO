import { expect, it } from 'vitest'
import { readDay, readPastDay } from './read-day'

const MONDAY = '2026-12-28'

it.each([
  ['today', MONDAY],
  [' TOD ', MONDAY],
  ['Tomorrow', '2026-12-29'],
  ['tom', '2026-12-29'],
  ['fri', '2027-01-01'],
  ['Friday', '2027-01-01'],
  ['mon', '2027-01-04'], // not today itself
  ['next  week', '2027-01-04'],
  ['+3', '2026-12-31'],
  ['3d', '2026-12-31'],
  ['in 3 days', '2026-12-31'],
  ['2w', '2027-01-11'],
  ['in 2 weeks', '2027-01-11'],
  ['+2w', '2027-01-11'],
  ['28', MONDAY],
  ['15', '2027-01-15'],
  ['15th', '2027-01-15'],
  ['31', '2026-12-31'],
  ['jan 15', '2027-01-15'],
  ['15 Jan', '2027-01-15'],
  ['january 15th', '2027-01-15'],
  ['dec 28', MONDAY],
  ['dec 27', '2027-12-27'],
  ['feb 28', '2027-02-28'],
  ['jan 15 2020', '2020-01-15'],
  ['Jan 15, 2027', '2027-01-15'],
  ['15 jan 2027', '2027-01-15'],
  ['2025-01-15', '2025-01-15'],
  ['feb 29 2028', '2028-02-29'],
])('reads %j', (typed, date) => {
  expect(readDay(typed, MONDAY)).toBe(date)
})

it.each([
  '',
  '1/2',
  '01.02.',
  'feb 31',
  'feb 29', // neither this year nor the next has one
  'feb 29 2027',
  '2027-02-29',
  '32',
  '0',
  '1999-12-31',
  'jan 1 2101',
  'friends',
  'next fri',
  'maybe',
])('does not read %j', typed => {
  expect(readDay(typed, MONDAY)).toBeNull()
})

it('goes over the ends of months and years', () => {
  expect(readDay('tom', '2026-12-31')).toBe('2027-01-01')
  expect(readDay('+1', '2028-02-28')).toBe('2028-02-29')
  expect(readDay('+1', '2027-02-28')).toBe('2027-03-01')
  expect(readDay('31', '2027-02-01')).toBe('2027-03-31')
  expect(readDay('30', '2027-01-31')).toBe('2027-03-30') // none in February
  expect(readDay('feb 29', '2027-03-01')).toBe('2028-02-29')
  expect(readDay('fri', '2027-01-01')).toBe('2027-01-08') // a Friday
})

it('reads only a full date while today is not known', () => {
  expect(readDay('2027-01-15', undefined)).toBe('2027-01-15')
  expect(readDay('jan 15 2027', undefined)).toBe('2027-01-15')
  expect(readDay('jan 15', undefined)).toBeNull()
  expect(readDay('fri', undefined)).toBeNull()
})

it.each([
  ['oct 8', '2026-10-08'],
  ['dec 28', MONDAY],
  ['dec 29', '2025-12-29'],
  ['jan 3 ', '2026-01-03'],
  ['fri', '2026-12-25'],
  ['mon', MONDAY],
  ['yesterday', '2026-12-27'],
  ['15', '2026-12-15'],
  ['31', '2026-10-31'], // November has none
  ['2025-01-15', '2025-01-15'],
  ['jan 15 2027', null],
  ['tomorrow', null],
  ['+3', null],
  ['soon', null],
])('reads %s as a day that has been', (typed, day) => {
  expect(readPastDay(typed, MONDAY)).toBe(day)
})
