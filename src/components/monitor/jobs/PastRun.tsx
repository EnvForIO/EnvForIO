/**
 * One past run as a row: its title and what it showed, at the right where
 * and when it ran, the day being said above it. A click opens it to
 * change anything said of it, or to say it now, all of it on the title's left
 * edge. Saved there, an answer also takes the run off the ended ones.
 */
import { useTranslation } from 'react-i18next'
import { useChangeJob, useDismissEndedJobs } from '@/api/jobs'
import type { JobRecord } from '@/lib/tauri-bindings'
import { fullMoment } from '@/lib/day-label'
import { cn } from '@/lib/utils'
import { useMachineLabel } from '../useMachineLabel'
import { spanText } from './ended'
import { OUTCOME_COLOR } from './outcome'
import { RunCode } from './RunCode'
import { shortCommit } from './run-code'
import { RunIdea } from './RunIdea'
import { CopyRunLink } from './CopyRunLink'
import { RunLink } from './RunLink'
import { OutcomePicker, QUIET_BUTTON } from './RunMarks'
import { RunMentions } from './RunMentions'
import { RunText } from './RunText'
import { runTitle, shortText } from './run-title'
import { tip } from '@/lib/tip'
import { WriteNote } from '@/pages/notes/templates'
import { named } from '@/i18n/words'

export function PastRun({
  id,
  run,
  isOpen,
  onToggle,
}: {
  id: string // of the element
  run: JobRecord
  isOpen: boolean
  onToggle: () => void
}) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  const place = {
    name: run.name,
    machine: label(run.target),
    gpus: run.gpus.join(', '),
  }
  const { outcome } = run
  const isAnswered = outcome !== null || run.result !== ''

  return (
    // Brought into view, it stands below what came before it.
    <article id={id} className="scroll-mt-40">
      <h3>
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={onToggle}
          className="flex w-full items-center gap-4 px-(--page-pad) py-2.5 text-start text-ui tabular-nums hover:bg-accent"
        >
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 items-baseline gap-3">
              <span className="truncate font-medium">
                {run.aim || run.name}
              </span>
              {/* Only when it is news; open, it is said in full below. */}
              {run.code && run.commitBefore && !isOpen && (
                <span className="shrink-0 text-xs text-muted-foreground">
                  {t('monitor.code.changedTo', {
                    commit: shortCommit(run.code.commit),
                  })}
                </span>
              )}
            </span>
            <span
              // Open, the same words stand in the fields below.
              className={cn(
                'flex min-w-0 items-center gap-1.5',
                isOpen && 'invisible'
              )}
            >
              {outcome && (
                <>
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ background: OUTCOME_COLOR[outcome] }}
                  />
                  <span className="shrink-0 text-muted-foreground">
                    {run.result === ''
                      ? t(`monitor.runs.outcome.${outcome}`)
                      : named(t(`monitor.runs.outcome.${outcome}`), '').trim()}
                  </span>
                </>
              )}
              {run.result !== '' && (
                <span className="truncate">{run.result}</span>
              )}
              {!isAnswered && (
                <span
                  className={cn(
                    'truncate text-muted-foreground',
                    run.short && 'text-soon'
                  )}
                >
                  {run.short
                    ? shortText(run.short, t)
                    : t('monitor.runs.unanswered')}
                </span>
              )}
            </span>
          </span>
          <span className="max-w-[45%] shrink-0 text-end text-xs text-muted-foreground">
            <span className="block truncate">
              {t(run.aim ? 'monitor.runs.script' : 'monitor.runs.place', place)}
            </span>
            <span
              {...tip(fullMoment(run.endedAt ?? run.lastSeenAt))}
              className="block truncate"
            >
              {spanText(run, t)}
            </span>
          </span>
        </button>
      </h3>
      {isOpen && <Said run={run} />}
    </article>
  )
}

/** Everything the user says of a run, each part saved by itself. */
function Said({ run }: { run: JobRecord }) {
  const { t } = useTranslation()
  const change = useChangeJob()
  const dismiss = useDismissEndedJobs()
  const saveResult = async (result: string) => {
    await change.mutateAsync({ id: run.id, change: { result } })
    if (result !== '') await dismiss.mutateAsync([run.id])
  }

  return (
    <div className="flex flex-col gap-1 px-(--page-pad) pb-3">
      <RunText
        value={run.aim}
        placeholder={t('monitor.runs.askAimEnded')}
        onSave={aim => change.mutateAsync({ id: run.id, change: { aim } })}
        className="bg-field"
      />
      <RunText
        value={run.result}
        placeholder={t('monitor.runs.ask')}
        label={t('monitor.runs.askAbout', { name: runTitle(run, t) })}
        autoFocus={run.result === ''}
        onSave={saveResult}
        className="bg-field"
      />
      {run.short && (run.result !== '' || run.outcome !== null) && (
        <p className="text-xs text-soon">{shortText(run.short, t)}</p>
      )}
      <div className="-mx-2 flex min-w-0 flex-wrap items-center">
        <OutcomePicker job={run} onPicked={() => dismiss.mutate([run.id])} />
        <div className="flex min-w-0">
          <RunIdea job={run} />
        </div>
        <RunLink job={run} />
        <CopyRunLink id={run.id} />
        <WriteNote
          about={{ type: 'Run', id: run.id }}
          className={cn(QUIET_BUTTON, 'flex items-center gap-1.5')}
        />
      </div>
      <RunCode run={run} />
      <RunMentions id={run.id} />
    </div>
  )
}
