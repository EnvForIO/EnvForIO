/**
 * The machines in one line, for My Day: what runs, what has ended, what is
 * free, and when that was read. While Monitor is closed only the jobs of
 * machines with alerts on are still read, so the parts can be of different
 * times: the oldest of them is told.
 */
import type { JobRecord, MonitorTarget, Sample } from '@/lib/tauri-bindings'
import { targetId } from '../machine'
import { myJobs, readCards } from './facts'

export interface Glance {
  running: number
  ended: number
  free: number
  at: number | null // null: nothing in it comes from a reading
}

/** Null when there is nothing to say, or no machine but this PC. */
export function glance({
  machines,
  history,
  errors,
  myNames,
  alerts,
  running,
  ended,
}: {
  machines: MonitorTarget[]
  history: Record<string, Sample[]>
  errors: Record<string, string>
  myNames: string[]
  alerts: MonitorTarget[]
  running: JobRecord[]
  ended: JobRecord[]
}): Glance | null {
  if (machines.every(m => m.kind === 'local')) return null
  const readings = machines
    .map(target => ({ target, history: history[targetId(target)] ?? [] }))
    .filter(r => r.history.length > 0 && !(targetId(r.target) in errors))
  const cards = readCards(readings, myNames)
  const free = cards.filter(card => card.state === 'free').length
  // Rust knows better about the jobs it follows: it still reads them.
  const followed = new Set(alerts.map(targetId))
  const others = myJobs(cards).filter(j => !followed.has(targetId(j.target)))
  // A job with a title has a record elsewhere too, but only the readings of
  // an open Monitor keep that one up to date.
  const known = running.filter(job => followed.has(targetId(job.target)))

  const times = known.map(job => job.lastSeenAt)
  if (free + others.length > 0) {
    times.push(...readings.map(r => r.history.at(-1)?.atMs ?? 0))
  }
  const told = {
    running: known.length + others.length,
    ended: ended.length,
    free,
  }
  if (told.running + told.ended + told.free === 0) return null
  return { ...told, at: times.length > 0 ? Math.min(...times) : null }
}
