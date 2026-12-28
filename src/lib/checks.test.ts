import { expect, it } from 'vitest'
import {
  checkCalendar,
  checkFeed,
  checkHours,
  checkYear,
  type Check,
} from './checks'

const sort = (check: Check, texts: string[]) =>
  texts.filter(text => check(text) === null)

it('tells what a field can take', () => {
  expect(sort(checkYear, ['', '2024', ' 2024 ', '20225', '20', 'x'])).toEqual([
    '',
    '2024',
    ' 2024 ',
  ])
  const hours = ['', '0', '7.5', '24', '8h', '7h 30m', '45m']
  expect(sort(checkHours, [...hours, '25', '-1', '25h', 'x'])).toEqual(hours)
  expect(
    sort(checkFeed, [
      'quantamagazine.org',
      'https://a.b/feed',
      'two words',
      'x',
    ])
  ).toEqual(['quantamagazine.org', 'https://a.b/feed'])
  expect(
    sort(checkCalendar, [
      'webcal://a.b/x.ics',
      'https://a.b/x.ics',
      'a.b/x.ics',
      'C:\\Users\\me\\my courses.ics',
      '"C:\\courses.ics"',
      '\\\\server\\courses.ics',
      '/home/me/courses.ics',
      'courses.ics',
    ])
  ).toEqual([
    'webcal://a.b/x.ics',
    'https://a.b/x.ics',
    'C:\\Users\\me\\my courses.ics',
    '"C:\\courses.ics"',
    '\\\\server\\courses.ics',
    '/home/me/courses.ics',
  ])
})
