/**
 * The idea a run was for. While the user has not said, that of the script's
 * last run is suggested: shown as such, connected with the answer or with
 * one click, and taken off with one click for good.
 */
import { useTranslation } from 'react-i18next'
import { LightbulbIcon } from 'lucide-react'
import { XIcon } from '@/components/marks'
import { useChangeJob } from '@/api/jobs'
import { IconButton } from '@/components/IconButton'
import type { JobRecord } from '@/lib/tauri-bindings'
import { IdeaPicker, QUIET_BUTTON } from './RunMarks'
import { tip } from '@/lib/tip'

export function RunIdea({
  job,
  onPicked,
  withAnswer = false,
}: {
  job: JobRecord
  withAnswer?: boolean // saving the answer beside it connects the suggestion
  onPicked?: () => void // the choice is made: where the focus goes on
}) {
  const { t } = useTranslation()
  const change = useChangeJob()
  const { suggestedIdea } = job
  if (!suggestedIdea) return <IdeaPicker job={job} onPicked={onPicked} />

  const set = (idea: number | null) => {
    change.mutate({ id: job.id, change: { idea } })
    onPicked?.()
  }
  return (
    <div className="flex min-w-0 items-center text-xs text-muted-foreground">
      <LightbulbIcon className="ms-2 size-3.5 shrink-0" />
      <span
        {...tip(
          withAnswer ? t('monitor.runs.suggestedHint') : suggestedIdea.title
        )}
        className="ms-1.5 me-1 truncate"
      >
        {t('monitor.runs.suggested', { title: suggestedIdea.title })}
      </span>
      <button
        type="button"
        onClick={() => set(suggestedIdea.id)}
        className={QUIET_BUTTON}
      >
        {t('monitor.runs.takeIdea')}
      </button>
      <IdeaPicker
        job={job}
        onPicked={onPicked}
        label={t('monitor.runs.otherIdea')}
      />
      <IconButton
        label={t('monitor.runs.noIdea')}
        onClick={() => set(null)}
        className="mx-2 hover:text-foreground"
      >
        <XIcon className="size-3.5" />
      </IconButton>
    </div>
  )
}
