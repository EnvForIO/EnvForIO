import { act, render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { listen } from '@tauri-apps/api/event'
import { expect, it, vi } from 'vitest'
import { ThemeProvider } from './ThemeProvider'

it('follows a theme chosen in another window', () => {
  let tell: ((event: { payload: { theme: string } }) => void) | undefined
  vi.mocked(listen).mockImplementation((name, handler) => {
    if (name === 'theme-changed') tell = handler as unknown as typeof tell
    return Promise.resolve(() => undefined)
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ThemeProvider>
        <p>card</p>
      </ThemeProvider>
    </QueryClientProvider>
  )
  act(() => tell?.({ payload: { theme: 'dark' } }))
  expect(document.documentElement).toHaveClass('dark')
  act(() => tell?.({ payload: { theme: 'light' } }))
  expect(document.documentElement).not.toHaveClass('dark')
})
