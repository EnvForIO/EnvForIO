/**
 * What is said of the code a run was started from: "9f3c2ab on main, 3 files
 * changed". It was read when EnvForIO first saw the run. When that was some
 * time after the start the words say so, as the folder may have moved on.
 */
import type { TFunction } from 'i18next'
import { inText, moment } from '@/lib/day-label'
import type { JobRecord, RunCode } from '@/lib/tauri-bindings'
import { duration } from '../format'
import { inRow } from '@/i18n/words'

/** Of a run in Monitor that nothing follows there is no more than this. */
export type CodeOf = Pick<JobRecord, 'code' | 'startedAt' | 'commitBefore'>

const LATE_MS = 5 * 60_000 // Monitor open, a server is read well within this
const LONGEST_BRANCH = 28 // letters

export const shortCommit = (commit: string) => commit.slice(0, 7)

const cut = (branch: string) =>
  branch.length > LONGEST_BRANCH
    ? `${branch.slice(0, LONGEST_BRANCH - 1)}…`
    : branch

/** `withTime`: where the rest cannot be asked for, it always says when. */
export function codeText(
  code: RunCode,
  startedAt: number,
  t: TFunction,
  withTime = false
): string {
  const commit = shortCommit(code.commit)
  const isLate = code.readAt - startedAt >= LATE_MS
  return inRow(
    code.branch
      ? t('monitor.code.on', { commit, branch: cut(code.branch) })
      : commit,
    // Not read must not look like nothing changed.
    code.changed === null
      ? t('monitor.code.unknown')
      : code.changed > 0 && t('monitor.code.changed', { count: code.changed }),
    (isLate || withTime) &&
      t('monitor.code.asOf', { at: inText(moment(code.readAt)) })
  )
}

export function changesText(code: RunCode, t: TFunction): string {
  if (code.changed === null) return t('monitor.code.changesUnknown')
  return code.changed === 0
    ? t('monitor.code.changesNone')
    : t('monitor.code.changes', { count: code.changed })
}

/** When it was read, and what that means for a run that was seen late. */
export function readText(
  code: RunCode,
  startedAt: number,
  t: TFunction
): string {
  const at = inText(moment(code.readAt))
  const after = Math.floor((code.readAt - startedAt) / 1000)
  return after < 60
    ? t('monitor.code.read', { at })
    : t('monitor.code.readLate', { at, time: duration(after) })
}
