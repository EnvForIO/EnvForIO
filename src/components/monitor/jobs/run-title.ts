/**
 * How a run is called wherever it is shown: by what it was to test, in the
 * user's words. Without them by its script and when it started, which is all
 * EnvForIO knows that tells two runs of a script apart: a command's
 * arguments are never kept, they can hold keys.
 */
import type { TFunction } from 'i18next'
import { inText, moment } from '@/lib/day-label'
import type { JobRecord, ShortRun } from '@/lib/tauri-bindings'

export const runTitle = (
  job: Pick<JobRecord, 'aim' | 'name' | 'startedAt'>,
  t: TFunction
): string =>
  job.aim ||
  t('monitor.runs.untitled', {
    name: job.name,
    at: inText(moment(job.startedAt)),
  })

/** "7h", "2.5h", "40 min": a usual length is a rough one. */
export function roughly(ms: number, t: TFunction): string {
  const minutes = Math.round(ms / 60_000)
  if (minutes < 60) return t('monitor.runs.minutes', { count: minutes })
  const hours = ms / 3_600_000
  if (hours >= 48) {
    return t('monitor.runs.days', { count: Math.round(hours / 24) })
  }
  const count = hours < 10 ? Math.round(hours * 2) / 2 : Math.round(hours)
  return t('monitor.runs.hours', { count })
}

/** Sets the length beside the usual one; that it went wrong is not known. */
export const shortText = (short: ShortRun, t: TFunction): string =>
  t('monitor.runs.short', {
    count: short.runs,
    usual: roughly(short.usualMs, t),
  })
