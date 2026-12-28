/**
 * The user's own jobs: what each is testing, script, machine and cards, how
 * long it has run and the memory it holds; below them those that ended,
 * asking what they showed. A row opens the machine.
 */
import { useTranslation } from 'react-i18next'
import { HistoryIcon } from 'lucide-react'
import { useRunningJobs } from '@/api/jobs'
import { Button } from '@/components/ui/button'
import type { JobRecord, MonitorTarget } from '@/lib/tauri-bindings'
import { useJobStore } from '@/store/job-store'
import { targetId } from '../machine'
import { Alerts } from './Alerts'
import { AlertsOffer } from './AlertsOffer'
import { EndedJobs } from './EndedJobs'
import { recordOf, type Job } from './facts'
import { Panel } from './Panel'
import { RunningJob } from './RunningJob'

export function MyJobs({
  jobs,
  ended,
  unsure,
  machines,
  now,
  onOpen,
}: {
  jobs: Job[]
  ended: JobRecord[]
  unsure: string | null // why "none" would say too much
  machines: MonitorTarget[]
  now: number
  onOpen: (target: MonitorTarget) => void
}) {
  const { t } = useTranslation()
  const setPastOpen = useJobStore(state => state.setPastOpen)
  const { data: records = [] } = useRunningJobs(2000)
  const servers = machines.filter(
    m => m.kind === 'ssh' && jobs.some(j => targetId(j.target) === targetId(m))
  )

  return (
    <Panel
      title={t('monitor.jobs.mine')}
      action={
        <div className="flex items-center">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1.5 px-2 text-xs"
            onClick={() => setPastOpen(true)}
          >
            <HistoryIcon className="size-3.5" />
            {t('monitor.runs.title')}
          </Button>
          <Alerts machines={machines} />
        </div>
      }
      empty={
        jobs.length + ended.length === 0 &&
        (unsure ?? t('monitor.jobs.noneMine'))
      }
    >
      {jobs.map(job => (
        <RunningJob
          key={job.id}
          job={job}
          record={recordOf(job, records, now)}
          now={now}
          onOpen={onOpen}
        />
      ))}
      <AlertsOffer servers={servers} />
      <EndedJobs jobs={ended} onOpen={onOpen} />
    </Panel>
  )
}
