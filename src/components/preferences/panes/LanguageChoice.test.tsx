import { afterEach, expect, it, vi } from 'vitest'
import { showLanguage } from '@/i18n/start'
import { render, screen } from '@/test/test-utils'
import { LanguageChoice } from './LanguageChoice'

vi.mock('@/lib/tauri-bindings', () => ({
  unwrapResult: (r: { data: unknown }) => r.data,
  commands: {
    loadPreferences: vi
      .fn()
      .mockResolvedValue({ status: 'ok', data: { language: null } }),
  },
}))

afterEach(() => showLanguage('en'))

it('says "Language" also in a language one may not read', async () => {
  await showLanguage('zh-Hans')
  render(<LanguageChoice />)
  const choice = await screen.findByRole('combobox', {
    name: '语言 / Language',
  })
  expect(choice).toHaveTextContent('跟随系统') // nobody chose one
})

it('says it once in English', async () => {
  render(<LanguageChoice />)
  const choice = await screen.findByRole('combobox', { name: 'Language' })
  expect(choice).toHaveTextContent('System default')
})
