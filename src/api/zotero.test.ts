/** After a sync the maps are read again, also when no paper changed. */
import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'
import { commands } from '@/lib/tauri-bindings'
import { mapKey } from './library-map'
import { syncZotero } from './zotero'

it.each([null, { added: 1, changed: 0, removed: 0 }])(
  'reads an open map again after a sync that changed %o',
  async changes => {
    const status = { state: 'Ready', readAt: '2026-01-01T00:00:00Z', changes }
    Object.assign(commands, {
      zoteroStatus: vi.fn().mockResolvedValue({ status: 'ok', data: status }),
      refreshZotero: vi.fn().mockResolvedValue({ status: 'ok', data: status }),
    })
    const client = new QueryClient()
    const read = vi.fn().mockResolvedValue('map')
    const stop = new QueryObserver(client, {
      queryKey: [...mapKey, 'all'],
      queryFn: read,
      staleTime: Infinity,
    }).subscribe(() => undefined)
    await vi.waitFor(() => expect(read).toHaveBeenCalledOnce())
    await syncZotero(client)
    expect(read).toHaveBeenCalledTimes(2)
    stop()
  }
)
