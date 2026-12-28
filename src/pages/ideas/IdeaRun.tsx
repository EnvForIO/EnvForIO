/**
 * A run in an idea's log: what it showed, as any other entry reads, and in
 * small print which run said so. It is edited in Monitor, Past runs.
 */
import { useTranslation } from 'react-i18next'
import { openUrl } from '@tauri-apps/plugin-opener'
import { XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { useChangeJob } from '@/api/jobs'
import { ranText } from '@/components/monitor/jobs/ended'
import { OUTCOME_COLOR } from '@/components/monitor/jobs/outcome'
import { useMachineLabel } from '@/components/monitor/useMachineLabel'
import type { JobRecord } from '@/lib/tauri-bindings'

export function IdeaRun({ run }: { run: JobRecord }) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  const change = useChangeJob()
  const connect = (idea: number | null) =>
    change.mutateAsync({ id: run.id, change: { idea } })
  const disconnect = async () => {
    const idea = run.idea?.id ?? null
    await connect(null)
    toast(t('ideas.runRemoved'), {
      action: { label: t('undo.undo'), onClick: () => void connect(idea) },
    })
  }

  return (
    <>
      <div className="min-w-0 flex-1">
        {run.aim !== '' && <p className="text-muted-foreground">{run.aim}</p>}
        {run.result !== '' && <p>{run.result}</p>}
        <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground tabular-nums">
          {run.outcome && (
            <span className="flex items-center gap-1.5 text-foreground">
              <span
                className="size-2 rounded-full"
                style={{ background: OUTCOME_COLOR[run.outcome] }}
              />
              {t(`monitor.runs.outcome.${run.outcome}`)}
            </span>
          )}
          <span>
            {t('ideas.run', {
              name: run.name,
              machine: label(run.target),
              gpus: run.gpus.join(', '),
              time: ranText(run, t),
            })}
          </span>
          {run.link !== '' && (
            <button
              type="button"
              title={run.link}
              onClick={() => void openUrl(run.link)}
              className="text-primary hover:underline"
            >
              {t('ideas.runLink')}
            </button>
          )}
        </p>
      </div>
      <button
        type="button"
        className="self-start opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
        onClick={() => void disconnect()}
        aria-label={t('ideas.removeRun')}
      >
        <XIcon className="size-3" />
      </button>
    </>
  )
}
