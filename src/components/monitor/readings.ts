/**
 * What is known of each machine right now. A reading kept from the last
 * visit, or from before a connection got stuck, says nothing about now: the
 * machine then counts as being read, and only those that answered are
 * counted.
 */
import type { TFunction } from 'i18next'
import { useNow } from '@/hooks/useNow'
import type { MonitorTarget, Sample } from '@/lib/tauri-bindings'
import { useMonitorStore } from '@/store/monitor-store'
import { tally, type Card } from './jobs/facts'
import { status, targetId, type Status } from './machine'
import { together } from '@/i18n/words'

/** An older sample is the last reading, not how the machine is. */
const STALE_MS = 15_000

export interface MachineReading {
  target: MonitorTarget
  samples: Sample[] // newest last
  last: Sample | undefined // also an old one
  answered: boolean
  state: Status
}

export function readingOf(
  target: MonitorTarget,
  samples: Sample[],
  error: string | undefined,
  now: number,
  staleMs = STALE_MS
): MachineReading {
  const last = samples.at(-1)
  const fresh = last && now - last.atMs < staleMs ? last : undefined
  const state = status(fresh, error)
  const answered = state !== 'connecting' && state !== 'unreachable'
  return { target, samples, last, answered, state }
}

/** `staleMs`: longer where the machines are read less often. */
export function useReadings(
  machines: MonitorTarget[],
  staleMs?: number
): MachineReading[] {
  const history = useMonitorStore(state => state.history)
  const errors = useMonitorStore(state => state.errors)
  const now = useNow(5000)
  return machines.map(target => {
    const id = targetId(target)
    return readingOf(target, history[id] ?? [], errors[id], now, staleMs)
  })
}

/** `all`: every machine answered, so "none" means none. */
export type Known = 'all' | 'part' | 'reading' | 'silent'

export function known(readings: MachineReading[]): Known {
  if (readings.every(r => r.answered)) return 'all'
  if (readings.some(r => r.answered)) return 'part'
  return readings.some(r => r.state === 'connecting') ? 'reading' : 'silent'
}

/** The line under both titles: the machines that answered with their GPUs,
 *  then how many did not. */
export function summary(
  readings: MachineReading[],
  cards: Card[], // of those that answered
  t: TFunction
): string {
  const count = (state: Status) =>
    readings.filter(r => r.state === state).length
  const reading = count('connecting')
  const silent = count('unreachable')
  const online = readings.filter(r => r.answered).length
  const { used, held, free } = tally(cards)
  return together(
    online > 0 && t('monitor.answer.online', { count: online }),
    cards.length > 0 &&
      t(held > 0 ? 'monitor.summaryHeld' : 'monitor.summary', {
        gpus: t('monitor.jobs.cards', { count: cards.length }),
        used,
        held,
        free,
      }),
    reading > 0 && t('monitor.answer.reading', { count: reading }),
    silent > 0 && t('monitor.answer.silent', { count: silent })
  )
}
