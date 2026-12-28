/**
 * An ended job, asking what it showed. A sentence and Enter keep the answer
 * and clear the job from the list; whether it worked and which idea it was
 * for can be added on the way. The cross clears it unanswered.
 */
import { useTranslation } from 'react-i18next'
import { XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { useChangeJob, useDismissEndedJobs } from '@/api/jobs'
import { Button } from '@/components/ui/button'
import type { JobRecord, MonitorTarget } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { useJobStore } from '@/store/job-store'
import { useMachineLabel } from '../useMachineLabel'
import { endedText, ranText, resultLineId } from './ended'
import { Row } from './Panel'
import { IdeaPicker, OutcomePicker } from './RunMarks'
import { RunText } from './RunText'

const focusLine = (id: number | undefined) => {
  if (id !== undefined) document.getElementById(resultLineId(id))?.focus()
}

export function EndedJob({
  job,
  next,
  onOpen,
}: {
  job: JobRecord
  next: number | undefined // the job to answer after this one
  onOpen: (target: MonitorTarget) => void
}) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  const change = useChangeJob()
  const dismiss = useDismissEndedJobs()
  const setPastOpen = useJobStore(state => state.setPastOpen)

  const save = (result: string) =>
    change.mutateAsync({ id: job.id, change: { result } })
  const finish = async (result: string) => {
    if (result === '' && !job.outcome && !job.idea) return
    if (result !== job.result) await save(result)
    await dismiss.mutateAsync([job.id])
    focusLine(next)
    toast(t('monitor.runs.kept'), {
      action: {
        label: t('monitor.runs.open'),
        onClick: () => setPastOpen(true),
      },
    })
  }
  // Out of sight until the row is pointed at or being answered, or it is set.
  const onDemand = (set: boolean) =>
    cn(
      !set &&
        'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 has-[[data-state=open]]:opacity-100'
    )

  return (
    <div className="group flex items-start pb-1.5">
      <div className="min-w-0 flex-1">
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
        {job.aim && (
          <p className="px-2 pb-1 text-sm text-[var(--m-muted)]">{job.aim}</p>
        )}
        <div className="flex items-start gap-1 px-2">
          <RunText
            id={resultLineId(job.id)}
            value={job.result}
            placeholder={t('monitor.runs.ask')}
            label={t('monitor.runs.askAbout', { name: job.name })}
            onSave={save}
            onEnter={finish}
            className="min-w-0 flex-1 bg-foreground/[0.04] focus:bg-transparent"
          />
          <div className={onDemand(job.outcome !== null)}>
            <OutcomePicker job={job} onPicked={() => focusLine(job.id)} />
          </div>
          <div className={cn('flex max-w-64', onDemand(job.idea !== null))}>
            <IdeaPicker job={job} onPicked={() => focusLine(job.id)} />
          </div>
        </div>
      </div>
      <Button
        size="icon"
        variant="ghost"
        className="mt-1.5 size-7 shrink-0 text-[var(--m-muted)]"
        aria-label={t('monitor.jobs.clear', { name: job.name })}
        onClick={() => dismiss.mutate([job.id])}
      >
        <XIcon className="size-3.5" />
      </Button>
    </div>
  )
}
