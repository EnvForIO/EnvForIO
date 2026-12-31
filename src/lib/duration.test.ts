import { afterEach, describe, expect, it } from 'vitest'
import i18n from '@/i18n/config'
import { barTime, duration, formatMinutes } from './duration'

afterEach(() => i18n.changeLanguage('en'))

describe('formatMinutes', () => {
  it('uses the shortest form', () => {
    expect(formatMinutes(45)).toBe('45m')
    expect(formatMinutes(120)).toBe('2h')
    expect(formatMinutes(90)).toBe('1h 30m')
  })
})

const H = 3600

it('writes how long something runs in two units', async () => {
  const all = () => [45, 12 * 60, H, 3 * H + 300, 48 * H, 52 * H].map(duration)
  const english = ['45s', '12m', '1h 00m', '3h 05m', '2d 0h', '2d 4h']
  expect(all()).toEqual(english)
  // Elsewhere without the one that is zero.
  i18n.addResourceBundle('zh', 'translation', {
    'duration.seconds': '{{s}}秒',
    'duration.minutes': '{{m}}分钟',
    'duration.hours': '{{h}}小时',
    'duration.both': '{{h}}小时{{m}}分钟',
    'duration.days': '{{d}}天{{h}}小时',
    'duration.wholeDays': '{{d}}天',
  })
  await i18n.changeLanguage('zh')
  const chinese = ['45秒', '12分钟', '1小时', '3小时5分钟', '2天', '2天4小时']
  expect(all()).toEqual(chinese)
})

it('writes a time short enough for a bar', () => {
  expect([45, 96, 600, 750].map(barTime)).toEqual(['45m', '2h', '10h', '13h'])
})
