/**
 * One line of an idea's Results. A run says what it showed, or what it was to
 * test and "What did it show?"; a click makes the words fields, in the same
 * place. The user's own entry is just its text.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { openUrl } from '@tauri-apps/plugin-opener'
import { useChangeJob } from '@/api/jobs'
import { useDeleteIdeaLog } from '@/api/ideas'
import { useToday } from '@/api/tasks'
import { ranText } from '@/components/monitor/jobs/ended'
import { OUTCOME_COLOR } from '@/components/monitor/jobs/outcome'
import { runTitle, shortText } from '@/components/monitor/jobs/run-title'
import { useDeleteAndOfferUndo } from '@/hooks/use-undo-toast'
import { notice } from '@/lib/notice'
import type { IdeaLog, JobRecord } from '@/lib/tauri-bindings'
import { fullDate, shortDate } from '@/pages/tasks/dates'
import { tip } from '@/lib/tip'
import { RemoveButton } from './Part'
import { Dot, Row } from './Row'
import { RunEdit } from './RunEdit'
import { inRow, inSentences } from '@/i18n/words'

export function ResultRow({ run }: { run: JobRecord }) {
  const { t } = useTranslation()
  const today = useToday()
  const change = useChangeJob()
  const [isOpen, setIsOpen] = useState(false)
  const { outcome, result } = run
  const title = runTitle(run, t)
  const word = outcome && t(`monitor.runs.outcome.${outcome}`)

  const connect = (idea: number | null) =>
    change.mutateAsync({ id: run.id, change: { idea } })
  const disconnect = async () => {
    const idea = run.idea?.id ?? null
    await connect(null)
    notice(t('ideas.runRemoved'), {
      action: { label: t('undo.undo'), onClick: () => void connect(idea) },
    })
  }

  const removeButton = (
    <RemoveButton
      label={t('ideas.removeRun')}
      onClick={() => void disconnect().catch(() => undefined)}
    />
  )
  const when = inRow(shortDate(run.date, today), ranText(run, t))
  const dot = outcome && OUTCOME_COLOR[outcome]

  if (isOpen)
    return (
      <div className="group relative flex items-start gap-5 py-1.5">
        <Dot color={dot} />
        <RunEdit run={run} onClose={() => setIsOpen(false)} />
        <span className="shrink-0 text-xs/5 text-muted-foreground tabular-nums">
          {when}
        </span>
        {removeButton}
      </div>
    )
  return (
    <Row
      dot={dot}
      title={result || title}
      isOpen={false}
      onToggle={() => setIsOpen(true)}
      about={
        <>
          {result !== '' || word ? (
            <span className="line-clamp-2 break-words">
              {inSentences(word, result !== '' && title)}
            </span>
          ) : (
            <span className="text-primary">{t('monitor.runs.ask')}</span>
          )}
          {result === '' && !word && run.short && (
            <span className="text-soon">{shortText(run.short, t)}</span>
          )}
          {run.link !== '' && (
            <button
              type="button"
              {...tip(run.link)}
              onClick={() => void openUrl(run.link)}
              className="relative z-1 shrink-0 text-primary hover:underline"
            >
              {t('ideas.runLink')}
            </button>
          )}
        </>
      }
      end={when}
    >
      {removeButton}
    </Row>
  )
}

export function EntryRow({ entry }: { entry: IdeaLog }) {
  const { t } = useTranslation()
  const today = useToday()
  const remove = useDeleteIdeaLog()
  const offerUndo = useDeleteAndOfferUndo()
  return (
    <div className="group relative flex items-start gap-3 py-1.5">
      <span className="min-w-0 flex-1 ps-7 text-ui break-words">
        {entry.text}
      </span>
      <span
        {...tip(fullDate(entry.date))}
        className="shrink-0 text-xs/5 text-muted-foreground"
      >
        {shortDate(entry.date, today)}
      </span>
      <RemoveButton
        label={t('ideas.deleteLog')}
        onClick={() => offerUndo(entry.text, remove.mutateAsync(entry.id))}
      />
    </div>
  )
}
