import { focusManager } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'
import { commands } from '@/lib/tauri-bindings'
import { act, render, waitFor } from '@/test/test-utils'
import { useTasks, useTaskSync } from './tasks'

function MyDay() {
  useTaskSync()
  useTasks('MyDay')
  return null
}

it('reads My Day again when a new day begins', async () => {
  render(<MyDay />)
  await waitFor(() => expect(commands.listTasks).toHaveBeenCalledTimes(1))
  vi.mocked(commands.getToday).mockResolvedValue('2026-11-20')
  // Back from sleep.
  act(() => {
    focusManager.setFocused(false)
    focusManager.setFocused(true)
  })
  await waitFor(() => expect(commands.listTasks).toHaveBeenCalledTimes(2))
})
