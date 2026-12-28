import { expect, it } from 'vitest'
import i18n from '@/i18n/config'
import { sinceText } from './since'

const t = i18n.t.bind(i18n)
const at = (text: string) => new Date(text).getTime()
const monday = at('2026-12-28T09:02')

it.each([
  ['2026-12-28T00:40', 'Since 00:40'], // worked past midnight
  ['2026-12-27T18:40', 'Since yesterday, 18:40'],
  ['2026-12-25T18:20', 'Since Dec 25, 18:20'],
  ['2026-12-21T09:30', 'In the last 7 days'],
])('%s', (time, since) => {
  expect(sinceText(at(time), monday, t)).toBe(since)
})
