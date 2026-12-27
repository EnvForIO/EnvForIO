/**
 * How an ended job's end and length read. When nothing could read the
 * machine around the end (EnvForIO closed, no network), it says between
 * which times the job ended, not a time it does not know.
 */
import type { TFunction } from 'i18next'
import type { EndedJob } from '@/lib/tauri-bindings'
import { duration } from '../format'

/** Readings are a minute apart in the background, more after a lost connection. */
const SURE_MS = 5 * 60_000

type Times = Pick<EndedJob, 'startedAt' | 'lastSeenAt' | 'endedAt'>

const known = (job: Times) => job.endedAt - job.lastSeenAt <= SURE_MS

/** "14:05", with the date when it was not today. */
function moment(ms: number): string {
  const at = new Date(ms)
  const time = { hour: '2-digit', minute: '2-digit' } as const
  return at.toDateString() === new Date().toDateString()
    ? at.toLocaleTimeString(undefined, time)
    : at.toLocaleString(undefined, { month: 'short', day: 'numeric', ...time })
}

export const endedText = (job: Times, t: TFunction): string =>
  known(job)
    ? t('monitor.jobs.endedAt', { at: moment(job.endedAt) })
    : t('monitor.jobs.endedBetween', {
        from: moment(job.lastSeenAt),
        to: moment(job.endedAt),
      })

export function ranText(job: Times, t: TFunction): string {
  const seconds = (until: number) => Math.floor((until - job.startedAt) / 1000)
  return known(job)
    ? duration(seconds(job.endedAt))
    : t('monitor.jobs.over', { time: duration(seconds(job.lastSeenAt)) })
}
