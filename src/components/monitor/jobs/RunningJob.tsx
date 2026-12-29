/**
 * A running job of the user's. What it is testing is its title once that is
 * written down, on any server; until then its script is.
 */
import { useTranslation } from 'react-i18next'
import { useChangeJob, useNoteJob } from '@/api/jobs'
import type { JobRecord, MonitorTarget } from '@/lib/tauri-bindings'
import { bytes, duration } from '../format'
import { useMachineLabel } from '../useMachineLabel'
import { seenJob, type Job } from './facts'
import { RunHead } from './RunHead'

export function RunningJob({
  job,
  record,
  now,
  onOpen,
}: {
  job: Job
  record: JobRecord | undefined // once Rust follows it
  now: number
  onOpen: (target: MonitorTarget) => void
}) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  const change = useChangeJob()
  const note = useNoteJob()
  const aim = record?.aim ?? ''
  const place = {
    name: job.name,
    machine: label(job.target),
    gpus: job.gpus.join(', '),
  }
  // Before anything is kept of it, what the reading itself says.
  const code = record?.code
    ? record
    : {
        code: job.code,
        startedAt: now - (job.runningSecs ?? 0) * 1000,
        commitBefore: null,
      }
  const save = (text: string) =>
    record
      ? change.mutateAsync({ id: record.id, change: { aim: text } })
      : note.mutateAsync({ job: seenJob(job, now), aim: text })

  return (
    <RunHead
      title={aim || job.name}
      place={t(aim ? 'monitor.runs.script' : 'monitor.runs.place', place)}
      run={code}
      aim={aim}
      ask={t('monitor.runs.askAim')}
      asked={t('monitor.runs.aimOf', { name: job.name })}
      onAim={job.target.kind === 'ssh' ? save : undefined}
      onOpen={() => onOpen(job.target)}
      long={job.runningSecs === null ? null : duration(job.runningSecs)}
      last={t('monitor.jobs.memoryOf', {
        used: bytes(job.memoryUsed),
        total: bytes(job.memoryTotal),
      })}
    />
  )
}
