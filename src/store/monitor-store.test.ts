import { expect, it } from 'vitest'
import type { MachineSample } from '@/lib/tauri-bindings'
import { useMonitorStore } from './monitor-store'

const reading = (atMs: number) =>
  ({
    target: { kind: 'local' },
    sample: { atMs, error: null },
  }) as MachineSample
const times = () =>
  Object.values(useMonitorStore.getState().history).map(h =>
    h.map(sample => sample.atMs)
  )

it('takes each reading once, and goes on when the clock is set back', () => {
  const { push } = useMonitorStore.getState()
  for (const at of [100_000, 101_000, 101_000, 100_500]) push([reading(at)])
  expect(times()).toEqual([[100_000, 101_000]])
  push([reading(41_000)])
  push([reading(42_000)])
  expect(times()).toEqual([[41_000, 42_000]])
})
