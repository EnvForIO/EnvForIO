import { describe, expect, it } from 'vitest'
import i18n from '@/i18n/config'
import type { Sample } from '@/lib/tauri-bindings'
import type { Card, CardState } from './jobs/facts'
import { known, readingOf, summary } from './readings'

const NOW = 1_000_000
const sample = (atMs: number) =>
  ({
    atMs,
    cpu: { usage: 1 },
    memory: { used: 0, total: 1 },
    gpus: [],
    drives: [],
  }) as unknown as Sample
const read = (host: string, atMs: number | null, error?: string) =>
  readingOf(
    { kind: 'ssh', host },
    atMs === null ? [] : [sample(atMs)],
    error,
    NOW
  )

const answered = read('a', NOW - 1000)
const old = read('b', NOW - 60_000)
const silent = read('c', NOW - 1000, 'timed out')

describe('readings', () => {
  it('an old reading or an error is no answer', () => {
    expect(answered.state).toBe('normal')
    expect([old.answered, old.state]).toEqual([false, 'connecting'])
    expect(old.last?.atMs).toBe(NOW - 60_000) // still there to show
    expect([silent.answered, silent.state]).toEqual([false, 'unreachable'])
  })

  it('knows for sure only when all answered', () => {
    expect(known([answered, answered])).toBe('all')
    expect(known([answered, old])).toBe('part')
    expect(known([old, silent])).toBe('reading')
    expect(known([silent])).toBe('silent')
  })

  it('counts those that did not answer', () => {
    const t = i18n.t.bind(i18n)
    expect(summary([answered], [], t)).toBe('1 machine online.')
    expect(summary([answered, old, silent], [], t)).toBe(
      '1 machine online. Reading 1 machine… 1 machine does not answer.'
    )
    expect(summary([old], [], t)).toBe('Reading 1 machine…')
  })

  it('counts every GPU once, also one that is held but idle', () => {
    const t = i18n.t.bind(i18n)
    const cards = (states: CardState[]) =>
      states.map(state => ({ state }) as Card)
    const all = cards(['mine', 'other', 'other', 'held', 'free'])
    expect(summary([answered], all, t)).toBe(
      '1 machine online. 5 GPUs: 1 free, 3 in use, 1 held but idle.'
    )
    expect(summary([answered], cards(['mine']), t)).toBe(
      '1 machine online. 1 GPU: 0 free, 1 in use.'
    )
  })
})
