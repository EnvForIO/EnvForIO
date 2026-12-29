/**
 * An ended run with its answer in place, for Monitor and My Day: what it was
 * called, where and how long it ran, then "What did it show?". Save, or Enter in
 * that line, keeps the answer and takes the run off the list, connecting the
 * idea that was suggested. The cross takes it off unanswered.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { XIcon } from '@/components/marks'
import { useChangeJob, useDismissEndedJobs } from '@/api/jobs'
import { IconButton } from '@/components/IconButton'
import { Button } from '@/components/ui/button'
import type { JobRecord, MonitorTarget } from '@/lib/tauri-bindings'
import { notice } from '@/lib/notice'
import { cn } from '@/lib/utils'
import { useJobStore } from '@/store/job-store'
import { useMachineLabel } from '../useMachineLabel'
import {
  endedText,
  focusResult,
  nextResult,
  ranText,
  resultLineId,
} from './ended'
import { RunHead } from './RunHead'
import { RunIdea } from './RunIdea'
import { IdeaPicker, OutcomePicker } from './RunMarks'
import { RunText } from './RunText'
import { runTitle, shortText } from './run-title'

/** Out of sight until the run is pointed at or being answered. */
const ON_DEMAND =
  'opacity-0 group-focus-within/run:opacity-100 group-hover/run:opacity-100 has-[[data-state=open]]:opacity-100'

export function EndedRun({
  job,
  onOpen,
  onClear,
}: {
  job: JobRecord
  onOpen?: (target: MonitorTarget) => void // a click on it opens its machine
  onClear?: () => void // the cross, where it must not leave Monitor's list
}) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  const change = useChangeJob()
  const dismiss = useDismissEndedJobs()
  const [typed, setTyped] = useState<string | null>(null) // null: nothing yet

  const title = runTitle(job, t)
  const text = typed ?? job.result
  const hasIdea = job.idea !== null || job.suggestedIdea !== null
  const isAnswered = (result: string) =>
    result !== '' || job.outcome !== null || job.idea !== null

  const save = (result: string) =>
    change.mutateAsync({ id: job.id, change: { result } })
  const finish = async (result: string) => {
    if (!isAnswered(result)) return
    const suggested = job.suggestedIdea
    if (result !== job.result) await save(result)
    if (suggested) {
      await change.mutateAsync({ id: job.id, change: { idea: suggested.id } })
    }
    const next = nextResult(job.id)
    await dismiss.mutateAsync([job.id])
    next?.focus()
    const idea = job.idea ?? suggested
    notice(
      idea
        ? t('monitor.runs.keptFor', { title: idea.title })
        : t('monitor.runs.kept'),
      {
        action: {
          label: t('monitor.runs.open'),
          onClick: () => useJobStore.getState().showPast(),
        },
      }
    )
  }
  const backToLine = () => focusResult(job.id)

  const place = {
    name: job.name,
    machine: label(job.target),
    gpus: job.gpus.join(', '),
  }
  return (
    <div className="group/run pb-1.5">
      <RunHead
        title={title}
        place={t(job.aim ? 'monitor.runs.script' : 'monitor.runs.place', place)}
        run={job}
        aim={job.aim}
        ask={t('monitor.runs.askAimEnded')}
        onAim={aim => change.mutateAsync({ id: job.id, change: { aim } })}
        onOpen={onOpen && (() => onOpen(job.target))}
        long={ranText(job, t)}
        last={endedText(job, t)}
      >
        <IconButton
          label={t('monitor.jobs.clear', { name: title })}
          onClick={onClear ?? (() => dismiss.mutate([job.id]))}
          className="text-muted-foreground hover:text-foreground"
        >
          <XIcon className="size-3.5" />
        </IconButton>
      </RunHead>
      {job.short && (
        <p className="px-2 pb-1 text-xs text-soon">{shortText(job.short, t)}</p>
      )}
      {/* The answers beside it have one width, so all fields end alike. */}
      <div className="-mt-1 flex items-start gap-1 px-2">
        <RunText
          id={resultLineId(job.id)}
          value={job.result}
          placeholder={t('monitor.runs.ask')}
          label={t('monitor.runs.askAbout', { name: title })}
          onSave={save}
          onEnter={finish}
          onType={setTyped}
          // In the accent: the one thing to do here.
          className="-ms-2 min-w-0 flex-1 placeholder:text-primary"
        />
        <div className="flex w-94 shrink-0 items-start gap-1">
          <div className={cn(job.outcome === null && ON_DEMAND)}>
            <OutcomePicker job={job} onPicked={backToLine} />
          </div>
          {!hasIdea && (
            <div className={ON_DEMAND}>
              <IdeaPicker job={job} onPicked={backToLine} />
            </div>
          )}
          {/* On the box: a button that is off has an opacity of its own. */}
          <div className={ON_DEMAND}>
            <Button
              size="sm"
              disabled={!isAnswered(text)}
              // A failure is told by the mutation; the answer stays in the line.
              onClick={() => void finish(text).catch(() => undefined)}
            >
              {t('monitor.runs.save')}
            </Button>
          </div>
        </div>
      </div>
      {hasIdea && (
        <div className="flex min-w-0">
          <RunIdea job={job} withAnswer onPicked={backToLine} />
        </div>
      )}
    </div>
  )
}
