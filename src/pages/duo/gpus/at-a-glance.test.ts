import { expect, it } from 'vitest'
import type { GpuSample, MonitorTarget, Sample } from '@/lib/tauri-bindings'
import { readingOf } from '@/components/monitor/readings'
import { atAGlance, CURRENT_MS } from './at-a-glance'
import { gpu, program, sample, server } from './made-up'

const NOW = 1_800_000_000_000
const read = (
  target: MonitorTarget,
  gpus: GpuSample[],
  ageMs = 0,
  error?: string
) => {
  const samples: Sample[] = [sample(gpus, NOW - ageMs)]
  return readingOf(target, samples, error, NOW, CURRENT_MS)
}
const mine = program({ mine: true, name: 'train.py', job: 7, runningSecs: 60 })
const other = program({ user: 'li' })

it('counts what is free and busy on each machine', () => {
  const a = server('a')
  const b = server('b')
  const glance = atAGlance(
    [
      read(a, [gpu(0, [mine]), gpu(1, [mine]), gpu(2)], 30_000),
      // Held without computing is not free.
      read(b, [gpu(0, [other], { usage: 0 }), gpu(1), gpu(2)]),
    ],
    []
  )
  expect(glance).toMatchObject({ free: 3, busy: 3, mine: 2 })
  expect(glance.lines.map(l => [l.id, l.free, l.cards.length])).toEqual([
    ['ssh:a', 1, 3],
    ['ssh:b', 2, 3],
  ])
  expect(glance.jobs).toMatchObject([{ name: 'train.py', gpus: [0, 1] }])
})

it('shows an old or failed reading, but counts nothing of it', () => {
  const glance = atAGlance(
    [
      read(server('old'), [gpu(0, [mine]), gpu(1)], CURRENT_MS + 1),
      read(server('gone'), [gpu(0)], 0, 'Connection refused'),
      readingOf(server('new'), [], undefined, NOW, CURRENT_MS),
    ],
    []
  )
  expect(glance).toMatchObject({ free: 0, busy: 0, mine: 0, jobs: [] })
  expect(
    glance.lines.map(l => [l.id, l.isCurrent, l.cards.length, l.reading.state])
  ).toEqual([
    ['ssh:old', false, 2, 'connecting'],
    ['ssh:gone', false, 1, 'unreachable'],
    ['ssh:new', false, 0, 'connecting'],
  ])
})

it('has no line for a machine without GPUs', () => {
  expect(atAGlance([read({ kind: 'local' }, [])], []).lines).toEqual([])
})
