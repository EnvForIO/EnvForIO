import { beforeEach, expect, it, vi } from 'vitest'
import { listen } from '@tauri-apps/api/event'
import { dayRange, fullMoment, shortDay, weekdayName } from '@/lib/day-label'
import { duration, formatMinutes } from '@/lib/duration'
import { commands } from '@/lib/tauri-bindings'
import i18n from './config'
import { showLanguage, startLanguage } from './start'
import { inRow, startSmall } from './words'

vi.mock('@/lib/tauri-bindings', () => ({
  commands: { getLanguage: vi.fn().mockResolvedValue('zh-Hans') },
}))

beforeEach(() => showLanguage('en'))

const TODAY = new Date(2026, 11, 28) // a Monday
const day = (y: number, m: number, d: number) => new Date(y, m - 1, d)

it('starts in the language Rust names and follows a change of it', async () => {
  await startLanguage()
  expect(i18n.language).toBe('zh-Hans')
  expect(document.documentElement.lang).toBe('zh-Hans')
  expect(i18n.t('tasks.today')).toBe('今天')
  expect(i18n.t('error.name.empty')).toBe('The name is empty') // not there yet

  vi.mocked(commands.getLanguage).mockResolvedValueOnce('ja')
  const [event, told] = vi.mocked(listen).mock.calls[0] ?? []
  expect(event).toBe('preferences-changed')
  told?.({ event: '', id: 1, payload: null })
  await vi.waitFor(() => expect(i18n.t('tasks.today')).toBe('今日'))
})

it('is English for a language it does not know', async () => {
  await showLanguage('ja')
  await showLanguage('fr')
  expect(i18n.language).toBe('en')
})

it.each([
  [
    'en',
    ['Tomorrow', 'Fri', 'Jan 15', 'Dec 28 to Jan 3', 'Mon Mo Monday'],
    ['Sunday, December 27, 2026, 15:07', '1h 30m', '2d 4h', 'A, B'],
  ],
  [
    'zh-Hans',
    ['明天', '周五', '1月15日', '12月28日至1月3日', '周一 一 星期一'],
    ['2026年12月27日 周日 15:07', '1小时30分钟', '2天4小时', 'A，B'],
  ],
  [
    'zh-Hant',
    ['明天', '週五', '1月15日', '12月28日至1月3日', '週一 一 星期一'],
    ['2026年12月27日 週日 15:07', '1小時30分鐘', '2天4小時', 'A，B'],
  ],
  [
    'ja',
    ['明日', '金曜日', '1月15日', '12月28日～1月3日', '月 月 月曜日'],
    ['2026年12月27日(日) 15:07', '1時間30分', '2日4時間', 'A、B'],
  ],
])('writes days, times and lists in %s', async (tag, days, times) => {
  await showLanguage(tag)
  expect([
    shortDay(day(2026, 12, 29), TODAY),
    shortDay(day(2027, 1, 1), TODAY),
    shortDay(day(2027, 1, 15), TODAY),
    dayRange(TODAY, day(2027, 1, 3), TODAY),
    (['short', 'tiny', 'long'] as const)
      .map(how => weekdayName('mon', how))
      .join(' '),
  ]).toEqual(days)
  expect([
    fullMoment(new Date(2026, 11, 27, 15, 7).getTime()),
    formatMinutes(90),
    duration((2 * 24 + 4) * 3600),
    inRow('A', null, '', 'B'),
  ]).toEqual(times)
})

it('changes first letters only where a language does', async () => {
  expect(startSmall('Not known')).toBe('not known')
  await showLanguage('ja')
  expect(startSmall('GPU 2')).toBe('GPU 2')
})

it('makes a language up in which nothing is plain', async () => {
  await showLanguage('en-XA')
  expect(i18n.t('tasks.subtasksProgress', { done: 1, total: 2 })).toMatch(
    /^⟦1 ǿƒ 2~+⟧$/
  )
})
