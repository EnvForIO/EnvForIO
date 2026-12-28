import { describe, expect, it } from 'vitest'
import type {
  CardWish,
  GpuSample,
  MonitorTarget,
  Sample,
} from '@/lib/tauri-bindings'
import type { MachineReading } from '../readings'
import type { Card, CardState } from './facts'
import { freeAlready, isBeyond, stillFree } from './wish'

const lab: MonitorTarget = { kind: 'ssh', host: 'lab' }
const dgx: MonitorTarget = { kind: 'ssh', host: 'dgx' }
const pc: MonitorTarget = { kind: 'local' }
const machines = [pc, lab, dgx]

const card = (
  target: MonitorTarget,
  index: number,
  state: CardState,
  mib = 24_564 // what an RTX 4090 reports
): Card => ({
  id: '',
  target,
  gpu: {
    index,
    name: 'RTX 4090',
    memoryUsed: 0,
    memoryTotal: mib * 2 ** 20,
  } as GpuSample,
  state,
  programs: [],
})
const wish = (over: Partial<CardWish> = {}): CardWish => ({
  count: 2,
  memoryGb: null,
  servers: [],
  ...over,
})
const already = (cards: Card[], over?: Partial<CardWish>) => {
  const found = freeAlready(wish(over), machines, cards)
  return found && [found.server, found.cards.map(c => c.index)]
}

describe('what is free already', () => {
  it('needs all of them on one server, not on this PC', () => {
    const apart = [
      card(pc, 0, 'free'),
      card(pc, 1, 'free'),
      card(lab, 0, 'free'),
      card(lab, 1, 'held'),
      card(dgx, 3, 'free'),
    ]
    expect(already(apart)).toBeNull()
    expect(already([...apart, card(dgx, 5, 'free')])).toEqual([dgx, [3, 5]])
  })

  it('looks only at the servers chosen', () => {
    const cards = [card(lab, 0, 'free'), card(dgx, 0, 'free')]
    expect(already(cards, { count: 1, servers: [dgx] })).toEqual([dgx, [0]])
  })

  it('takes a card for as large as it was sold', () => {
    const cards = [card(lab, 0, 'free'), card(lab, 1, 'free')]
    expect(already(cards, { memoryGb: 24 })).toEqual([lab, [0, 1]])
    expect(already(cards, { memoryGb: 32 })).toBeNull()
  })
})

describe('what no server has', () => {
  const reading = (target: MonitorTarget, cards: number | null) =>
    ({
      target,
      last:
        cards === null
          ? undefined
          : ({
              gpus: Array.from({ length: cards }, () => ({
                memoryTotal: 24_564 * 2 ** 20,
              })),
            } as Sample),
    }) as MachineReading

  it('is only said once all of them have answered', () => {
    const four = wish({ count: 4 })
    expect(isBeyond(four, [reading(lab, 2), reading(dgx, 2)])).toBe(true)
    expect(isBeyond(four, [reading(lab, 2), reading(dgx, null)])).toBe(false)
    expect(isBeyond(four, [reading(lab, 2), reading(dgx, 8)])).toBe(false)
    const large = wish({ memoryGb: 80 })
    expect(isBeyond(large, [reading(dgx, 8)])).toBe(true)
  })
})

describe('the GPUs found, later', () => {
  const found = {
    server: lab,
    cards: [0, 1].map(index => ({ index, name: '', memoryFree: 0 })),
    at: 0,
  }

  it('are free, taken, or not known', () => {
    const one = card(lab, 0, 'free')
    expect(stillFree(found, [one, card(lab, 1, 'free')])).toBe('free')
    expect(stillFree(found, [one, card(lab, 1, 'other')])).toBe('taken')
    expect(stillFree(found, [card(dgx, 0, 'free')])).toBe('unknown')
  })
})
