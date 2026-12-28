/**
 * One past run: at the left what ran, at the right in the user's own words
 * what it was to test and what it showed, all of it editable. What is not
 * filled in shows only while the run is pointed at or has the focus.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useChangeJob } from '@/api/jobs'
import type { JobRecord } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { useMachineLabel } from '../useMachineLabel'
import { endedText, ranText } from './ended'
import { RunLink } from './RunLink'
import { IdeaPicker, OutcomePicker, QUIET_BUTTON } from './RunMarks'
import { RunText } from './RunText'

export function PastRun({ run }: { run: JobRecord }) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  const change = useChangeJob()
  const [addingAim, setAddingAim] = useState(false)
  const onDemand = (set: boolean) =>
    cn(
      'flex min-w-0',
      !set &&
        'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 has-[[data-state=open]]:opacity-100'
    )

  return (
    <article className="group grid grid-cols-[14rem_minmax(0,1fr)] gap-6 py-3">
      <div className="min-w-0 pt-1 text-xs text-[var(--m-muted)] tabular-nums">
        <h3
          title={run.name}
          className="truncate text-sm font-medium text-foreground"
        >
          {run.name}
        </h3>
        <p className="truncate">
          {label(run.target)}, GPU {run.gpus.join(', ')}
        </p>
        <p>{endedText(run, t, true)}</p>
        <p>{t('monitor.jobs.ran', { time: ranText(run, t) })}</p>
      </div>
      <div className="flex min-w-0 flex-col">
        {(run.aim !== '' || addingAim) && (
          <div onBlur={() => setAddingAim(false)}>
            <RunText
              value={run.aim}
              placeholder={t('monitor.runs.askAim')}
              autoFocus={addingAim}
              onSave={aim =>
                change.mutateAsync({ id: run.id, change: { aim } })
              }
              className="text-muted-foreground focus:text-foreground"
            />
          </div>
        )}
        <RunText
          value={run.result}
          placeholder={t('monitor.runs.ask')}
          label={t('monitor.runs.askAbout', { name: run.name })}
          onSave={result =>
            change.mutateAsync({ id: run.id, change: { result } })
          }
        />
        <div className="flex min-w-0 items-center">
          <div className={cn(onDemand(run.outcome !== null), 'shrink-0')}>
            <OutcomePicker job={run} />
          </div>
          <div className={cn(onDemand(run.idea !== null), 'max-w-80')}>
            <IdeaPicker job={run} />
          </div>
          <div className={onDemand(run.link !== '')}>
            <RunLink job={run} />
          </div>
          {run.aim === '' && !addingAim && (
            <div className={cn(onDemand(false), 'shrink-0')}>
              <button
                type="button"
                onClick={() => setAddingAim(true)}
                className={QUIET_BUTTON}
              >
                {t('monitor.runs.addAim')}
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  )
}
