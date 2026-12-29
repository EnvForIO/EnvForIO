/**
 * A run's web page (its W&B run, a TensorBoard, a pull request): opens in
 * the browser. Without one, a field to paste the address into.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { openUrl } from '@tauri-apps/plugin-opener'
import { ExternalLinkIcon } from 'lucide-react'
import { XIcon } from '@/components/marks'
import { useChangeJob } from '@/api/jobs'
import type { JobRecord } from '@/lib/tauri-bindings'
import { IconButton } from '@/components/IconButton'
import { QUIET_BUTTON } from './RunMarks'
import { RunText } from './RunText'
import { tip } from '@/lib/tip'

/** "wandb.ai/me/project/…": which page it is, without the noise. */
const short = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '')

export function RunLink({ job }: { job: JobRecord }) {
  const { t } = useTranslation()
  const [adding, setAdding] = useState(false)
  const change = useChangeJob()
  const save = (link: string) =>
    change.mutateAsync({ id: job.id, change: { link } })

  if (job.link !== '') {
    return (
      <span className="group/link flex min-w-0 max-w-64 items-center text-xs">
        <button
          type="button"
          {...tip(job.link)}
          onClick={() => void openUrl(job.link)}
          className="flex min-w-0 items-center gap-1 rounded-sm px-2 text-primary hover:underline"
        >
          <ExternalLinkIcon className="size-3 shrink-0" />
          <span className="truncate">{short(job.link)}</span>
        </button>
        <IconButton
          label={t('monitor.runs.removeLink')}
          onClick={() => void save('')}
          className="text-muted-foreground opacity-0 group-hover/link:opacity-100 focus-visible:opacity-100"
        >
          <XIcon className="size-3" />
        </IconButton>
      </span>
    )
  }
  if (!adding) {
    return (
      <button
        type="button"
        onClick={() => setAdding(true)}
        className={QUIET_BUTTON}
      >
        {t('monitor.runs.addLink')}
      </button>
    )
  }
  return (
    <div className="w-72" onBlur={() => setAdding(false)}>
      <RunText
        value=""
        placeholder={t('monitor.runs.pasteLink')}
        onSave={save}
        autoFocus
        className="text-xs"
      />
    </div>
  )
}
