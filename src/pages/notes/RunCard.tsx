/** The card on a link to a run: its title, what it showed, and when and
 *  where it ran, and from which code. */
import { useTranslation } from 'react-i18next'
import { useRun } from '@/api/jobs'
import { endedText, ranText } from '@/components/monitor/jobs/ended'
import { OUTCOME_COLOR } from '@/components/monitor/jobs/outcome'
import { codeText } from '@/components/monitor/jobs/run-code'
import { runTitle } from '@/components/monitor/jobs/run-title'
import { useMachineLabel } from '@/components/monitor/useMachineLabel'
import { named } from '@/i18n/words'

export function RunCard({ id }: { id: number }) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  const { data: run, error } = useRun(id)
  if (error)
    return (
      <p className="text-xs text-muted-foreground">{t('notes.linkGone')}</p>
    )
  if (!run) return null
  const { outcome } = run
  const isAnswered = outcome !== null || run.result !== ''
  return (
    <div className="flex flex-col gap-1">
      <p className="line-clamp-2 text-ui font-medium">{runTitle(run, t)}</p>
      {isAnswered ? (
        <p className="line-clamp-6 text-ui">
          {outcome && (
            <span className="text-muted-foreground">
              <span
                className="me-1.5 inline-block size-2 rounded-full"
                style={{ background: OUTCOME_COLOR[outcome] }}
              />
              {run.result === ''
                ? t(`monitor.runs.outcome.${outcome}`)
                : named(t(`monitor.runs.outcome.${outcome}`), '')}
            </span>
          )}
          {run.result}
        </p>
      ) : (
        <p className="text-ui text-muted-foreground">
          {t('monitor.runs.unanswered')}
        </p>
      )}
      <div className="text-xs text-muted-foreground tabular-nums">
        <p>
          {t('linkCard.run', {
            ended: endedText(run, t),
            ran: ranText(run, t),
          })}
        </p>
        <p className="truncate">
          {t('linkCard.runOn', { name: run.name, machine: label(run.target) })}
        </p>
        {run.code && (
          <p className="line-clamp-2 break-words">
            {codeText(run.code, run.startedAt, t, true)}
          </p>
        )}
        {run.idea && (
          <p className="truncate">
            {t('linkCard.runFor', { title: run.idea.title })}
          </p>
        )}
      </div>
    </div>
  )
}
