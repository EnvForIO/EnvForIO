import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { commands, type AppPreferences } from '@/lib/tauri-bindings'
import { usePreferences, useSavePreferences } from './preferences'

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>
    {children}
  </QueryClientProvider>
)
const remembered = () => localStorage.getItem('ui-start-page')

beforeEach(() => localStorage.clear())

it('corrects the remembered start page when the saved one arrives', async () => {
  localStorage.setItem('ui-start-page', 'stats')
  vi.mocked(commands.loadPreferences).mockResolvedValueOnce({
    status: 'ok',
    data: { theme: 'light', start_page: 'monitor' } as AppPreferences,
  })
  renderHook(() => usePreferences(), { wrapper })
  await waitFor(() => expect(remembered()).toBe('monitor'))
})

it('remembers the start page once it is saved', async () => {
  const { result } = renderHook(() => useSavePreferences(), { wrapper })
  await result.current.mutateAsync({ start_page: 'reader' } as AppPreferences)
  expect(remembered()).toBe('reader')
})
