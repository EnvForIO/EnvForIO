/**
 * The last minute of samples for every machine on the overview, newest
 * last, keyed by targetId; why a machine cannot be read; and when each
 * was last read and last failed. Filled by useMonitorFeed from Rust's batches.
 */
import { create } from 'zustand'
import { targetId } from '@/components/monitor/machine'
import { keepSeen, seenBefore } from '@/components/monitor/silence'
import type { MachineSample, Sample } from '@/lib/tauri-bindings'

/** One sample a second: a minute of history. */
export const HISTORY = 60
/** A reading this much older is no late one: the clock was set back. */
const SET_BACK = 10_000 // ms

interface MonitorState {
  history: Record<string, Sample[]>
  errors: Record<string, string>
  lastSeen: Record<string, number>
  /** Of the machines in `errors`: when they were last tried in vain. */
  failedAt: Record<string, number>
  push: (batch: MachineSample[]) => void
}

export const useMonitorStore = create<MonitorState>()((set, get) => ({
  history: {},
  errors: {},
  lastSeen: seenBefore(),
  failedAt: {},
  push: batch => {
    set(state => {
      const history = { ...state.history }
      const lastSeen = { ...state.lastSeen }
      const failed: Record<string, string> = {}
      const failedNow: Record<string, number> = {}
      const answered = new Set<string>()
      for (const { target, sample } of batch) {
        const id = targetId(target)
        if (sample.error !== null) {
          failed[id] = sample.error
          failedNow[id] = sample.atMs
          continue
        }
        answered.add(id)
        const past = history[id] ?? []
        const ahead = (past.at(-1)?.atMs ?? 0) - sample.atMs
        const isSetBack = ahead > SET_BACK
        if (past.length > 0 && ahead >= 0 && !isSetBack) continue
        history[id] = [...(isSetBack ? [] : past), sample].slice(-HISTORY)
        lastSeen[id] = sample.atMs
      }
      // A machine that answered has no error any more.
      const kept = <T>(of: Record<string, T>) =>
        Object.fromEntries(
          Object.entries(of).filter(([id]) => !answered.has(id))
        )
      const errors = { ...kept(state.errors), ...failed }
      const failedAt = { ...kept(state.failedAt), ...failedNow }
      return { history, errors, lastSeen, failedAt }
    })
    keepSeen(get().lastSeen)
  },
}))
