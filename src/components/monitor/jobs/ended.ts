/**
 * How a run's end and length read. When nothing could read the machine
 * around the end (EnvForIO closed, no network), it says between which times
 * the job ended, not a time it does not know. A run that was not followed
 * to its end (alerts off, machine removed) says when it was last seen.
 */
import type { TFunction } from 'i18next'
import type { JobRecord } from '@/lib/tauri-bindings'
import { duration } from '../format'

/** Readings are a minute apart in the background, more after a lost connection. */
const SURE_MS = 5 * 60_000

type Times = Pick<JobRecord, 'startedAt' | 'lastSeenAt' | 'endedAt'>

const known = (job: Times) =>
  job.endedAt !== null && job.endedAt - job.lastSeenAt <= SURE_MS

const TIME = { hour: '2-digit', minute: '2-digit' } as const

/** "14:05", with the date when it was not today. */
export function moment(ms: number): string {
  const at = new Date(ms)
  return at.toDateString() === new Date().toDateString()
    ? at.toLocaleTimeString(undefined, TIME)
    : at.toLocaleString(undefined, { month: 'short', day: 'numeric', ...TIME })
}

/** `underItsDay`: the date stands above it already. */
export function endedText(
  job: Times,
  t: TFunction,
  underItsDay = false
): string {
  const at = underItsDay
    ? (ms: number) => new Date(ms).toLocaleTimeString(undefined, TIME)
    : moment
  if (job.endedAt === null) {
    return t('monitor.runs.lastSeen', { at: at(job.lastSeenAt) })
  }
  return known(job)
    ? t('monitor.jobs.endedAt', { at: at(job.endedAt) })
    : t('monitor.jobs.endedBetween', {
        from: moment(job.lastSeenAt),
        to: moment(job.endedAt),
      })
}

export function ranText(job: Times, t: TFunction): string {
  const seconds = (until: number) => Math.floor((until - job.startedAt) / 1000)
  return job.endedAt !== null && known(job)
    ? duration(seconds(job.endedAt))
    : t('monitor.jobs.over', { time: duration(seconds(job.lastSeenAt)) })
}

/** The element id of a job's result line, to put the focus there. */
export const resultLineId = (id: number) => `job-result-${id}`
