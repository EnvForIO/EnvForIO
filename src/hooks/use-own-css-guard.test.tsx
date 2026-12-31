import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { hiddenPart } from '@/lib/own-css/check'
import { putSheetAside } from '@/lib/own-css/sheet'
import { commands } from '@/lib/tauri-bindings'
import { useOwnCssGuard } from './use-own-css-guard'

vi.mock('@/lib/own-css/check', () => ({ hiddenPart: vi.fn(() => null) }))
vi.mock('@/lib/own-css', () => ({
  OWN_CSS_CHANGED: 'own-css-changed',
  onOwnCss: () => () => undefined,
  ownCssNow: () => 'a',
}))

const works = vi.fn().mockResolvedValue(null)
const fails = vi.fn().mockResolvedValue(null)
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>
    {children}
  </QueryClientProvider>
)

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  Object.assign(commands, {
    getOwnCss: vi.fn().mockResolvedValue({ trouble: null }),
    ownCssWorks: works,
    ownCssFails: fails,
  })
  renderHook(useOwnCssGuard, { wrapper })
})
afterEach(() => {
  putSheetAside(false)
  vi.useRealTimers()
})

it('looks again later, as an animation can hide the page then', () => {
  vi.advanceTimersByTime(1000)
  expect(works).toHaveBeenCalledTimes(1)
  vi.mocked(hiddenPart).mockReturnValue('Settings')
  vi.advanceTimersByTime(5000)
  expect(fails).toHaveBeenCalledWith('a', 'Settings')
  vi.mocked(hiddenPart).mockReturnValue(null)
})

it('waits for a pause of typing, but not for ever', () => {
  vi.advanceTimersByTime(1000)
  vi.mocked(hiddenPart).mockClear()
  const type = (seconds: number) => {
    for (let i = 0; i < seconds; i++) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))
      vi.advanceTimersByTime(1000)
    }
  }
  type(15)
  expect(hiddenPart).not.toHaveBeenCalled()
  type(6)
  expect(hiddenPart).toHaveBeenCalled()
})

it('does not judge a page while Settings has the sheet aside', () => {
  putSheetAside(true)
  vi.mocked(hiddenPart).mockClear()
  vi.advanceTimersByTime(6000)
  expect(hiddenPart).not.toHaveBeenCalled()
  expect(works).toHaveBeenCalledTimes(1) // Rust waits for a word
})
