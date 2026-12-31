import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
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

it('leaves the look to the main window, which may be ahead', async () => {
  const load = async () => {
    vi.mocked(commands.loadPreferences).mockResolvedValueOnce({
      status: 'ok',
      data: { theme: 'light', palette: 'plum' } as AppPreferences,
    })
    const { result } = renderHook(() => usePreferences(), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
  }
  localStorage.setItem('palette', 'linen')
  localStorage.setItem('palette-dark', 'onedark')
  history.replaceState(null, '', '/?window=duo-card')
  await load()
  expect(localStorage.getItem('palette')).toBe('linen')
  expect(localStorage.getItem('palette-dark')).toBe('onedark')
  history.replaceState(null, '', '/')
  await load()
  expect(localStorage.getItem('palette')).toBe('plum')
  expect(localStorage.getItem('palette-dark')).toBe('plum') // one for both
})

const refused = (key: string) => ({
  status: 'error' as const,
  error: {
    type: 'Refused' as const,
    said: { key, values: { why: 'in use' }, words: {} },
  },
})
const newClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } })

it('says that the settings file is damaged, and starts with the defaults', async () => {
  vi.mocked(commands.loadPreferences).mockResolvedValueOnce(
    refused('error.preferences.damaged')
  )
  const { result } = renderHook(() => usePreferences(), { wrapper })
  await waitFor(() => expect(result.current.data?.theme).toBe('system'))
  expect(String(toast.getToasts().at(-1)?.id)).toBe('preferences-damaged')
})

it('takes no defaults for a file that cannot be read now, or they would be saved', async () => {
  vi.mocked(commands.loadPreferences).mockResolvedValueOnce(
    refused('error.preferences')
  )
  const { result } = renderHook(() => usePreferences(), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={newClient()}>{children}</QueryClientProvider>
    ),
  })
  await waitFor(() => expect(result.current.isError).toBe(true))
  expect(result.current.data).toBeUndefined()
})
