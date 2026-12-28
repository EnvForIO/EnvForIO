/**
 * The user's own jobs: script, machine and cards, how long it has run, the
 * memory it holds and what it is to test; below them those that ended, on
 * machines with alerts on, asking what they showed. A row opens the machine.
 */
import { useTranslation } from 'react-i18next'
import { HistoryIcon } from 'lucide-react'
import { useAlertMachines, useRunningJobs } from '@/api/jobs'
import { Button } from '@/components/ui/button'
import type { JobRecord, MonitorTarget } from '@/lib/tauri-bindings'
import { useJobStore } from '@/store/job-store'
import { targetId } from '../machine'
import { Alerts } from './Alerts'
import { EndedJobs } from './EndedJobs'
import { recordOf, type Job } from './facts'
import { Panel } from './Panel'
import { RunningJob, type Following } from './RunningJob'

export function MyJobs({
  jobs,
  ended,
  machines,
  now,
  onOpen,
}: {
  jobs: Job[]
  ended: JobRecord[]
  machines: MonitorTarget[]
  now: number
  onOpen: (target: MonitorTarget) => void
}) {
  const { t } = useTranslation()
  const setPastOpen = useJobStore(state => state.setPastOpen)
  const { data: alerts } = useAlertMachines()
  const { data: records = [] } = useRunningJobs(2000)
  const on = new Set(alerts?.map(targetId))

  const following = (job: Job, i: number): Following => {
    if (alerts === undefined || job.target.kind !== 'ssh') return null
    const id = targetId(job.target)
    if (on.has(id)) return recordOf(job, records, now) ?? 'soon'
    // Offered once per machine, on its first job.
    return jobs.findIndex(j => targetId(j.target) === id) === i ? 'offer' : null
  }

  return (
    <Panel
      title={t('monitor.jobs.mine')}
      action={
        <div className="flex items-center">
          <Button
            size="sm"
            variant="ghost"
            className="h-6 gap-1.5 px-2 text-xs text-[var(--m-muted)]"
            onClick={() => setPastOpen(true)}
          >
            <HistoryIcon className="size-3.5" />
            {t('monitor.runs.title')}
          </Button>
          <Alerts machines={machines} />
        </div>
      }
      empty={jobs.length + ended.length === 0 && t('monitor.jobs.noneMine')}
    >
      {jobs.map((job, i) => (
        <RunningJob
          key={job.id}
          job={job}
          following={following(job, i)}
          onOpen={onOpen}
        />
      ))}
      <EndedJobs jobs={ended} onOpen={onOpen} />
    </Panel>
  )
}
