/** The user's running programs on the GPUs card: what each is testing or its
 *  script, where, and for how long. The first few; Monitor has them all. */
import { useTranslation } from 'react-i18next'
import { useRunningJobs } from '@/api/jobs'
import { duration } from '@/components/monitor/format'
import { recordOf, type Job } from '@/components/monitor/jobs/facts'
import { useMachineLabel } from '@/components/monitor/useMachineLabel'
import { useNow } from '@/hooks/useNow'
import type { MonitorTarget } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { LINK } from '../papers/lines'

const MOST = 3

export function MyRuns({
  jobs,
  isSure,
  onOpen,
}: {
  jobs: Job[]
  isSure: boolean // every machine has answered, so none means none
  onOpen: (target: MonitorTarget | null) => void
}) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  const now = useNow(5000)
  // Titles are written in the main window; reading them again costs nothing.
  const { data: records = [] } = useRunningJobs(10_000)
  return (
    <section className="py-1">
      <h2 className="px-2 text-xs font-medium">{t('monitor.jobs.mine')}</h2>
      {jobs.length === 0 && (
        <p className="px-2 py-1 text-xs text-muted-foreground">
          {t(isSure ? 'duo.gpus.noRuns' : 'monitor.unknown.part')}
        </p>
      )}
      {jobs.slice(0, MOST).map(job => (
        <button
          key={job.id}
          type="button"
          onClick={() => onOpen(job.target)}
          className="block w-full rounded-lg px-2 py-1 text-start hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        >
          <span className="flex items-baseline gap-2">
            <span className="min-w-0 flex-1 truncate">
              {recordOf(job, records, now)?.aim || job.name}
            </span>
            {job.runningSecs !== null && (
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {duration(job.runningSecs)}
              </span>
            )}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {t('monitor.runs.place', {
              machine: label(job.target),
              gpus: job.gpus.join(', '),
            })}
          </span>
        </button>
      ))}
      {jobs.length > MOST && (
        <button
          type="button"
          onClick={() => onOpen(null)}
          className={cn(LINK, 'mx-2')}
        >
          {t('monitor.jobs.andMore', { count: jobs.length - MOST })}
        </button>
      )}
    </section>
  )
}
