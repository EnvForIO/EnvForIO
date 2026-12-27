/** The user's ended jobs, below the running ones until cleared. */
import { useTranslation } from 'react-i18next'
import { XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { useDismissEndedJobs } from '@/api/jobs'
import { Button } from '@/components/ui/button'
import type { EndedJob, MonitorTarget } from '@/lib/tauri-bindings'
import { useMachineLabel } from '../useMachineLabel'
import { endedText, ranText } from './ended'
import { Row } from './Panel'

export function EndedJobs({
  jobs,
  onOpen,
}: {
  jobs: EndedJob[]
  onOpen: (target: MonitorTarget) => void
}) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  const dismiss = useDismissEndedJobs()
  const clear = (ids: number[]) =>
    dismiss.mutate(ids, { onError: e => toast.error(String(e)) })
  if (jobs.length === 0) return null

  return (
    <>
      <div className="mt-2 flex items-center justify-between px-2 text-xs text-[var(--m-muted)]">
        <h3>{t('monitor.jobs.ended')}</h3>
        {jobs.length > 1 && (
          <Button
            size="sm"
            variant="ghost"
            className="h-6 px-2 text-xs"
            onClick={() => clear(jobs.map(j => j.id))}
          >
            {t('monitor.jobs.clearAll')}
          </Button>
        )}
      </div>
      {jobs.map(job => (
        <div key={job.id} className="flex items-center">
          <Row onClick={() => onOpen(job.target)}>
            <span className="min-w-0 flex-1 text-[var(--m-muted)]">
              <span className="block truncate font-medium">{job.name}</span>
              <span className="block truncate text-xs">
                {label(job.target)}, GPU {job.gpus.join(', ')}
              </span>
            </span>
            <span className="shrink-0 text-end text-xs text-[var(--m-muted)]">
              <span className="block">{endedText(job, t)}</span>
              <span className="block">
                {t('monitor.jobs.ran', { time: ranText(job, t) })}
              </span>
            </span>
          </Row>
          <Button
            size="icon"
            variant="ghost"
            className="size-7 shrink-0 text-[var(--m-muted)]"
            aria-label={t('monitor.jobs.clear', { name: job.name })}
            onClick={() => clear([job.id])}
          >
            <XIcon className="size-3.5" />
          </Button>
        </div>
      ))}
    </>
  )
}
