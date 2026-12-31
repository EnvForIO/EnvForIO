import { invoke } from '@tauri-apps/api/core'
import { save } from '@tauri-apps/plugin-dialog'
import { toBlob } from 'html-to-image'
import { expect, it, vi } from 'vitest'
import { exportPng } from './export'

vi.mock('html-to-image', () => ({ toBlob: vi.fn() }))
vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }))
vi.mock('@tauri-apps/api/core', async original => ({
  ...(await original<object>()),
  invoke: vi.fn(),
}))

// The app's policy (tauri.conf.json) has no data: under connect-src.
it('saves the year card without a fetch of what was drawn', async () => {
  const fetching = vi.spyOn(globalThis, 'fetch')
  vi.mocked(save).mockResolvedValue('C:/card.png')
  vi.mocked(toBlob).mockResolvedValue(new Blob([new Uint8Array([1, 2, 3])]))

  expect(await exportPng(document.createElement('div'), 'year-2026')).toBe(true)

  const [command, bytes] = vi.mocked(invoke).mock.calls[0] ?? []
  expect(command).toBe('save_image')
  expect([...new Uint8Array(bytes as ArrayBuffer)]).toEqual([1, 2, 3])
  expect(fetching).not.toHaveBeenCalled()
})
