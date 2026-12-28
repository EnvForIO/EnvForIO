/**
 * The progress log of an idea: dated one-line entries and the results of
 * runs connected to it, newest first. New entries are dated today.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { XIcon } from 'lucide-react'
import { useIdeaJobs } from '@/api/jobs'
import { useAddIdeaLog, useDeleteIdeaLog, useIdeaLogs } from '@/api/ideas'
import { dateLabel } from '@/pages/tasks/dates'
import { useDeleteAndOfferUndo } from '@/hooks/use-undo-toast'
import { isEnter } from '@/lib/keys'
import { IdeaRun } from './IdeaRun'

export function IdeaLog({ ideaId }: { ideaId: number }) {
  const { t } = useTranslation()
  const { data: logs = [] } = useIdeaLogs(ideaId)
  const { data: runs = [] } = useIdeaJobs(ideaId)
  const add = useAddIdeaLog()
  const remove = useDeleteIdeaLog()
  const offerUndo = useDeleteAndOfferUndo()
  const [draft, setDraft] = useState('')
  // Both come newest first; a day's runs stand above what was written then.
  const entries = [
    ...runs.map(run => ({ date: run.date, run })),
    ...logs.map(log => ({ date: log.date, log })),
  ].sort((a, b) => b.date.localeCompare(a.date))

  return (
    <section className="flex flex-col gap-1">
      <input
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => {
          if (!isEnter(e) || draft.trim() === '') return
          add.mutate({ ideaId, text: draft })
          setDraft('')
        }}
        placeholder={t('ideas.addLog')}
        className="bg-transparent px-1 text-sm outline-none placeholder:text-muted-foreground"
      />
      {entries.map(entry => (
        <div
          key={'run' in entry ? `run-${entry.run.id}` : entry.log.id}
          className="group flex gap-3 border-l-2 py-1 pl-3 text-sm"
        >
          <span className="w-20 shrink-0 text-xs text-muted-foreground">
            {dateLabel(entry.date)}
          </span>
          {'run' in entry ? (
            <IdeaRun run={entry.run} />
          ) : (
            <>
              <span className="flex-1">{entry.log.text}</span>
              <button
                type="button"
                className="opacity-0 group-hover:opacity-100"
                onClick={() =>
                  offerUndo(entry.log.text, remove.mutateAsync(entry.log.id))
                }
                aria-label={t('ideas.deleteLog')}
              >
                <XIcon className="size-3" />
              </button>
            </>
          )}
        </div>
      ))}
    </section>
  )
}
