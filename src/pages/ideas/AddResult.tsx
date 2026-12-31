/**
 * Adds to an idea's Results in one line: type what happened and press Enter,
 * or pick one of the runs that are connected to no idea yet. The latest of
 * those are offered before anything is typed; words find older ones.
 */
import { useDeferredValue, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAddIdeaLog } from '@/api/ideas'
import { EVERY_RUN, useChangeJob, usePastJobs } from '@/api/jobs'
import { useToday } from '@/api/tasks'
import { runTitle } from '@/components/monitor/jobs/run-title'
import { useKeptText } from '@/hooks/use-kept-text'
import { isEnter } from '@/lib/keys'
import type { JobRecord } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { shortDate } from '@/pages/tasks/dates'
import { PlusIcon } from 'lucide-react'
import { lineKey } from './parts'
import { inRow } from '@/i18n/words'

const LOOKED = 60 // runs read, most are connected already
const OFFERED = 4

export function AddResult({
  ideaId,
  running,
}: {
  ideaId: number
  running: JobRecord[]
}) {
  const { t } = useTranslation()
  const today = useToday()
  const id = useId()
  const add = useAddIdeaLog()
  const change = useChangeJob()
  const [text, setText] = useKeptText(lineKey(ideaId, 'log'))
  const [hasFocus, setHasFocus] = useState(false)
  const typed = text.trim()
  const [moved, setMoved] = useState<number | null>(null)
  const search = useDeferredValue(typed)
  const { data: past = [] } = usePastJobs({ ...EVERY_RUN, search }, LOOKED)

  // Those most likely for this idea first; a running one of them is in
  // Results already, with a button of its own.
  const likely = (run: JobRecord) => Number(run.suggestedIdea?.id === ideaId)
  const going = typed === '' ? running.filter(run => !likely(run)) : []
  const runs = [...going, ...past]
    .filter(run => run.idea === null)
    .sort((a, b) => likely(b) - likely(a))
    .slice(0, OFFERED)

  // The typed text is the first choice, so Enter always adds what was typed.
  const first = typed === '' ? 0 : 1
  const count = first + runs.length
  const at = moved !== null && moved < count ? moved : first - 1

  const clear = () => (setText(''), setMoved(null))
  const take = (index: number) => {
    const run = runs[index - first]
    if (run) change.mutate({ id: run.id, change: { idea: ideaId } })
    else if (typed !== '') add.mutate({ ideaId, text: typed })
    else return
    clear()
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (isEnter(e)) take(at)
    else if (e.key === 'ArrowDown' && count > 0) setMoved((at + 1) % count)
    else if (e.key === 'ArrowUp' && count > 0)
      setMoved((at + count - (at < 0 ? 0 : 1)) % count)
    else return
    e.preventDefault()
  }
  const option = (index: number) => ({
    id: `${id}-${index}`,
    role: 'option',
    'aria-selected': index === at,
    // The cursor stays in the line.
    onMouseDown: (e: React.MouseEvent) => e.preventDefault(),
    onMouseMove: () => index !== at && setMoved(index),
    onClick: () => take(index),
    className: cn(
      'flex min-h-8 items-center gap-3 rounded-md px-2 py-1 text-ui',
      index === at && 'bg-accent'
    ),
  })
  const isOpen = hasFocus && count > 0

  return (
    <div onFocus={() => setHasFocus(true)} onBlur={() => setHasFocus(false)}>
      <div className="add-row flex items-center gap-3">
        <PlusIcon className="size-4 shrink-0" />
        <input
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={`${id}-list`}
          aria-activedescendant={isOpen && at >= 0 ? `${id}-${at}` : undefined}
          value={text}
          onChange={e => (setText(e.target.value), setMoved(null))}
          onKeyDown={onKeyDown}
          placeholder={t('ideas.addLog')}
          aria-label={t('ideas.addLog')}
          className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
        />
      </div>
      {isOpen && (
        <div
          id={`${id}-list`}
          role="listbox"
          aria-label={t('ideas.addLog')}
          className="absolute inset-x-0 top-full z-20 mt-1 rounded-xl bg-popover p-1 shadow-(--float)"
        >
          {typed !== '' && (
            <div key="entry" {...option(0)}>
              <span className="truncate">
                {t('ideas.addEntry', { text: typed })}
              </span>
            </div>
          )}
          {runs.length > 0 && (
            <p className="px-2 pt-1.5 pb-1 text-xs text-muted-foreground">
              {t('ideas.orConnect')}
            </p>
          )}
          {runs.map((run, i) => (
            <div key={run.id} {...option(first + i)}>
              <span className="min-w-2/5 shrink-[99] grow truncate">
                {run.result || runTitle(run, t)}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {inRow(
                  (run.aim || run.result) && run.name,
                  run.endedAt === null
                    ? t('ideas.stillRunning')
                    : shortDate(run.date, today)
                )}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
