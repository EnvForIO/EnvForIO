import { expect, it, vi } from 'vitest'
import { listen } from '@tauri-apps/api/event'
import { act, renderHook } from '@testing-library/react'
import { useSelectedDuoDay } from './events'

const pick = (day: string) =>
  act(() =>
    vi.mocked(listen).mock.lastCall?.[1]({ event: '', id: 0, payload: day })
  )

it('shows the picked day until the next morning in its own window', () => {
  const { result, rerender } = renderHook(
    ({ today }) => useSelectedDuoDay(today, { first: '2026-12-31' }),
    { initialProps: { today: '2026-12-29' } }
  )
  expect(result.current).toBe('2026-12-31') // taken out with it
  pick('2026-12-29')
  expect(result.current).toBe('2026-12-29')
  rerender({ today: '2026-12-30' })
  expect(result.current).toBe('2026-12-30')
  pick('2026-12-28')
  expect(result.current).toBe('2026-12-28')
})

it('keeps the picked day in mini mode', () => {
  const { result, rerender } = renderHook(
    ({ today }) => useSelectedDuoDay(today),
    { initialProps: { today: '2026-12-29' } }
  )
  pick('2026-12-31')
  rerender({ today: '2026-12-30' })
  expect(result.current).toBe('2026-12-31')
})
