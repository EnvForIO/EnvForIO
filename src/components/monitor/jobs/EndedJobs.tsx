/** The user's ended jobs, below the running ones until answered or cleared. */
import { useTranslation } from 'react-i18next'
import { useDismissEndedJobs } from '@/api/jobs'
import { Button } from '@/components/ui/button'
import type { JobRecord, MonitorTarget } from '@/lib/tauri-bindings'
import { EndedRun } from './EndedRun'

export function EndedJobs({
  jobs,
  onOpen,
}: {
  jobs: JobRecord[]
  onOpen: (target: MonitorTarget) => void
}) {
  const { t } = useTranslation()
  const dismiss = useDismissEndedJobs()
  if (jobs.length === 0) return null

  return (
    <>
      <div className="mt-2 flex items-center justify-between px-2 text-xs text-[var(--m-muted)]">
        <h3>{t('monitor.jobs.ended')}</h3>
        {jobs.length > 1 && (
          <Button
            size="sm"
            variant="ghost"
            className="h-6 px-2 text-xs text-muted-foreground"
            onClick={() => dismiss.mutate(jobs.map(j => j.id))}
          >
            {t('monitor.jobs.clearAll')}
          </Button>
        )}
      </div>
      {jobs.map(job => (
        <EndedRun key={job.id} job={job} onOpen={onOpen} />
      ))}
    </>
  )
}
