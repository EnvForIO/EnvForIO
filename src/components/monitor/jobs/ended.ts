/**
 * How a run's end and length read. When nothing could read the machine
 * around the end (EnvForIO closed, no network), it says between which times
 * the job ended, not a time it does not know. A run that was not followed
 * to its end (alerts off, machine removed) says when it was last seen.
 */
import type { TFunction } from 'i18next'
import { clock, inText, moment } from '@/lib/day-label'
import type { JobRecord } from '@/lib/tauri-bindings'
import { duration } from '../format'

/** Readings are a minute apart in the background, more after a lost connection. */
const SURE_MS = 5 * 60_000

type Times = Pick<JobRecord, 'startedAt' | 'lastSeenAt' | 'endedAt'>

const known = (job: Times) =>
  job.endedAt !== null && job.endedAt - job.lastSeenAt <= SURE_MS

const isSameDay = (a: number, b: number) =>
  new Date(a).toDateString() === new Date(b).toDateString()

/** `underItsDay`: the date stands above it already. */
export function endedText(
  job: Times,
  t: TFunction,
  underItsDay = false
): string {
  const said = (ms: number) => inText(moment(ms))
  const at = underItsDay ? clock : said
  if (job.endedAt === null) {
    return t('monitor.runs.lastSeen', { at: at(job.lastSeenAt) })
  }
  return known(job)
    ? t('monitor.jobs.endedAt', { at: at(job.endedAt) })
    : t('monitor.jobs.endedBetween', {
        // It may have been a day before the end, and then says so.
        from: (isSameDay(job.lastSeenAt, job.endedAt) ? at : said)(
          job.lastSeenAt
        ),
        to: at(job.endedAt),
      })
}

export function ranText(job: Times, t: TFunction): string {
  const seconds = (until: number) => Math.floor((until - job.startedAt) / 1000)
  return job.endedAt !== null && known(job)
    ? duration(seconds(job.endedAt))
    : t('monitor.jobs.over', { time: duration(seconds(job.lastSeenAt)) })
}

/** Start, end and length for a run listed under the day it ended on. */
export function spanText(job: Times, t: TFunction): string {
  const end = job.endedAt ?? job.lastSeenAt
  const from = isSameDay(job.startedAt, end)
    ? clock(job.startedAt)
    : moment(job.startedAt)
  const time = ranText(job, t)
  return known(job)
    ? t('monitor.runs.span', {
        from,
        to: clock(end),
        time,
      })
    : t('monitor.runs.spanUnsure', { from, end: endedText(job, t, true), time })
}

const LINE = 'job-result-'

/** The element id of a job's result line, to put the focus there. */
export const resultLineId = (id: number) => `${LINE}${id}`

export const focusResult = (id: number) =>
  document.getElementById(resultLineId(id))?.focus()

/** The line to answer after this one: the next on the page, else the one
 *  before. Read from the page, so a list need not say what comes next. */
export function nextResult(id: number): HTMLElement | undefined {
  const lines = [...document.querySelectorAll<HTMLElement>(`[id^="${LINE}"]`)]
  const at = lines.findIndex(line => line.id === resultLineId(id))
  return lines[at + 1] ?? lines[at - 1]
}
