import { beforeEach, describe, expect, it, vi } from 'vitest'
import { commands, type AppPreferences } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import { openStartPage } from './sidebar-pages'

const saved = (start_page: AppPreferences['start_page']) =>
  vi.mocked(commands.loadPreferences).mockResolvedValueOnce({
    status: 'ok',
    data: { start_page } as AppPreferences,
  })

describe('openStartPage', () => {
  beforeEach(() => useUIStore.getState().selectView('MyDay'))

  it('opens a full page', async () => {
    saved('monitor')
    await openStartPage()
    expect(useUIStore.getState().page).toBe('monitor')
  })

  it('opens a task list', async () => {
    saved('important')
    await openStartPage()
    expect(useUIStore.getState()).toMatchObject({
      page: null,
      selectedView: 'Important',
    })
  })

  it('does not keep the window empty when no answer comes', async () => {
    vi.useFakeTimers()
    vi.mocked(commands.loadPreferences).mockReturnValueOnce(
      new Promise(() => undefined)
    )
    const opened = openStartPage()
    await vi.runAllTimersAsync()
    await opened // would time out if it still waited
    vi.useRealTimers()
    expect(useUIStore.getState().page).toBeNull()
  })

  it('stays on My Day when the preferences cannot be read', async () => {
    vi.mocked(commands.loadPreferences).mockRejectedValueOnce(new Error('x'))
    await openStartPage()
    expect(useUIStore.getState()).toMatchObject({
      page: null,
      selectedView: 'MyDay',
    })
  })
})
