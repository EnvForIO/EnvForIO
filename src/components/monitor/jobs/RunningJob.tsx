/**
 * A running job of the user's, with a line for what it is meant to test.
 * That line needs a record of the job, which only machines with alerts on
 * have; elsewhere it offers to switch them on.
 */
import { useTranslation } from 'react-i18next'
import { BellIcon } from 'lucide-react'
import { toast } from 'sonner'
import { errorText } from '@/api/papers'
import { useChangeJob, useSetMachineAlerts } from '@/api/jobs'
import type { JobRecord, MonitorTarget } from '@/lib/tauri-bindings'
import { bytes, duration } from '../format'
import { useMachineLabel } from '../useMachineLabel'
import type { Job } from './facts'
import { Row } from './Panel'
import { RunText } from './RunText'

/** `soon`: alerts are on, the record comes with the next reading. */
export type Following = JobRecord | 'soon' | 'offer' | null

export function RunningJob({
  job,
  following,
  onOpen,
}: {
  job: Job
  following: Following
  onOpen: (target: MonitorTarget) => void
}) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  const change = useChangeJob()
  const setAlerts = useSetMachineAlerts()

  return (
    <div>
      <Row onClick={() => onOpen(job.target)}>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{job.name}</span>
          <span className="block truncate text-xs text-[var(--m-muted)]">
            {label(job.target)}, GPU {job.gpus.join(', ')}
          </span>
        </span>
        <span className="w-20 text-end">
          {job.runningSecs !== null && duration(job.runningSecs)}
        </span>
        <span className="w-36 text-end text-xs text-[var(--m-muted)]">
          {t('monitor.jobs.memoryOf', {
            used: bytes(job.memoryUsed),
            total: bytes(job.memoryTotal),
          })}
        </span>
      </Row>
      {following === 'offer' && (
        <button
          type="button"
          onClick={() =>
            setAlerts.mutate(
              { target: job.target, on: true },
              { onError: e => toast.error(errorText(e)) }
            )
          }
          className="mb-1.5 ms-2 flex items-center gap-1.5 rounded-sm text-xs text-[var(--m-muted)] hover:text-foreground"
        >
          <BellIcon className="size-3.5" />
          {t('monitor.runs.offerAlerts', { machine: label(job.target) })}
        </button>
      )}
      {following !== 'offer' && following !== null && (
        <div className="-mt-1 mb-1 ps-2">
          <RunText
            key={following === 'soon' ? 'soon' : following.id}
            value={following === 'soon' ? '' : following.aim}
            placeholder={t('monitor.runs.askAim')}
            label={t('monitor.runs.aimOf', { name: job.name })}
            disabled={following === 'soon'}
            onSave={aim =>
              following === 'soon'
                ? Promise.resolve()
                : change.mutateAsync({ id: following.id, change: { aim } })
            }
            className="-mx-2 w-[calc(100%+0.5rem)]"
          />
        </div>
      )}
    </div>
  )
}
