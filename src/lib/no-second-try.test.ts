/** What the user asked for once is done once, also when it is refused. */
import { expect, it, vi } from 'vitest'
import { MutationObserver } from '@tanstack/react-query'
import { queryClient } from './query-client'

it('never runs a refused change again: Undo would then take back an older one', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const undo = vi.fn().mockRejectedValue({ type: 'Refused' })
  const change = new MutationObserver(queryClient, { mutationFn: undo })
  const asked = change.mutate(undefined).catch(() => 'refused')
  await vi.advanceTimersByTimeAsync(5000) // longer than any second try waits
  expect(await asked).toBe('refused')
  expect(undo).toHaveBeenCalledTimes(1)
  vi.useRealTimers()
})
