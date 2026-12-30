import { expect, it } from 'vitest'
import { showLanguage } from '@/i18n/start'
import { dayTyped, dueTyped, readDue } from './due'

const TODAY = '2026-12-28' // a Monday
const read = (typed: string, isPast = false) => {
  const due = readDue(typed, TODAY, isPast)
  return due && [due.day, due.hasTime ? due.time : null, due.isAoe]
}

it.each([
  ['Dec 30 04:00', '2026-12-30', '04:00', false],
  ['fri 5:00 pm', '2027-01-01', '17:00', false],
  ['Dec 30 04:00 AoE', '2026-12-30', '04:00', true],
  ['1月15日 04:00', '2027-01-15', '04:00', false],
  ['１月１５日　０４：００', '2027-01-15', '04:00', false],
  ['周五 下午3点', '2027-01-01', '15:00', false],
  ['1月15日下午3点半', '2027-01-15', '15:30', false],
  ['1月15日23点59分 AoE', '2027-01-15', '23:59', true],
  ['下週三 晚上8點', '2027-01-06', '20:00', false],
  ['来週水曜 午後3時', '2027-01-06', '15:00', false],
  ['1月15日', '2027-01-15', null, false],
])('reads %s', (typed, day, time, isAoe) => {
  expect(read(typed)).toEqual([day, time, isAoe])
})

it.each(['周五 3点', '下午3点', '1月15日 25点', '3月', 'Dec 30 04:60'])(
  'does not read %s',
  typed => {
    expect(read(typed)).toBeNull()
  }
)

it('takes the last such day for what has been', () => {
  const day = (typed: string) => read(typed, true)?.[0]
  expect(day('oct 1')).toBe('2026-10-01')
  expect(day('10月1日')).toBe('2026-10-01')
  expect(day('周五')).toBe('2026-12-25')
  expect(day('feb 29')).toBe('2024-02-29')
  expect(day('jan 15 2027')).toBe('2027-01-15') // with its year only that one
})

it('reads again what it writes, in every language', async () => {
  const at = new Date(2027, 0, 15, 4, 0).getTime()
  for (const tag of ['zh-Hans', 'zh-Hant', 'ja', 'en']) {
    await showLanguage(tag)
    expect(read(dueTyped(at, TODAY))).toEqual(['2027-01-15', '04:00', false])
    expect(read(dayTyped('2026-10-01', TODAY))?.[0]).toBe('2026-10-01')
  }
})
