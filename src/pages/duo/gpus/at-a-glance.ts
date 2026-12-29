/**
 * What the GPU card says, worked out from the machines' last readings: how
 * many GPUs are free and busy, on which machine, and the user's own runs. The
 * rules of what is free and whose a run is are Monitor's (`jobs/facts.ts`).
 *
 * Notable rules:
 * - a machine counts while its reading is current: read twice a minute, that
 *   is one of the last minute and a half
 * - after that, or without an answer, its last reading is shown as such
 * - a machine without GPUs has no line
 * - busy is all that is not free, also memory held without computing
 */
import type { MonitorTarget } from '@/lib/tauri-bindings'
import {
  myJobs,
  readCards,
  type Card,
  type Job,
} from '@/components/monitor/jobs/facts'
import { targetId } from '@/components/monitor/machine'
import type { MachineReading } from '@/components/monitor/readings'

/** Three readings missed. */
export const CURRENT_MS = 90_000

export interface Line {
  id: string
  target: MonitorTarget
  reading: MachineReading
  cards: Card[] // of an old reading too
  free: number
  isCurrent: boolean
}

export interface AtAGlance {
  lines: Line[]
  free: number
  busy: number
  mine: number
  jobs: Job[]
}

export function atAGlance(
  readings: MachineReading[],
  myNames: string[]
): AtAGlance {
  const cardsOf = (answered: boolean) =>
    readCards(
      readings
        .filter(r => r.answered === answered)
        .map(r => ({ target: r.target, history: r.samples })),
      myNames
    )
  const current = cardsOf(true)
  const all = [...current, ...cardsOf(false)]
  const isFree = (card: Card) => card.state === 'free'
  const lines = readings
    .map(reading => {
      const id = targetId(reading.target)
      const cards = all.filter(c => targetId(c.target) === id)
      return {
        id,
        target: reading.target,
        reading,
        cards,
        free: cards.filter(isFree).length,
        isCurrent: reading.answered,
      }
    })
    .filter(line => line.cards.length > 0 || !line.isCurrent)
  const free = current.filter(isFree).length
  return {
    lines,
    free,
    busy: current.length - free,
    mine: current.filter(card => card.state === 'mine').length,
    jobs: myJobs(current),
  }
}
