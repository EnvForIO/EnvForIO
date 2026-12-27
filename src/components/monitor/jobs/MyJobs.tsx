/**
 * The user's own jobs: script, machine and cards, how long it has run and
 * the memory it holds; below them those that ended, on machines with
 * alerts on. A row opens the machine.
 */
import { useTranslation } from 'react-i18next'
import type { EndedJob, MonitorTarget } from '@/lib/tauri-bindings'
import { bytes, duration } from '../format'
import { Alerts } from './Alerts'
import { EndedJobs } from './EndedJobs'
import type { Job } from './facts'
import { Panel, Row } from './Panel'
import { useMachineLabel } from '../useMachineLabel'

export function MyJobs({
  jobs,
  ended,
  machines,
  onOpen,
}: {
  jobs: Job[]
  ended: EndedJob[]
  machines: MonitorTarget[]
  onOpen: (target: MonitorTarget) => void
}) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  return (
    <Panel
      title={t('monitor.jobs.mine')}
      action={<Alerts machines={machines} />}
      empty={jobs.length + ended.length === 0 && t('monitor.jobs.noneMine')}
    >
      {jobs.map(job => (
        <Row key={job.id} onClick={() => onOpen(job.target)}>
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
      ))}
      <EndedJobs jobs={ended} onOpen={onOpen} />
    </Panel>
  )
}
