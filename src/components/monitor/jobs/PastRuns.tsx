/**
 * Past runs: every ended job with what it showed, newest first, by day. The
 * search looks in the script, the machine, the idea and the user's words.
 */
import { useDeferredValue, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeftIcon, SearchIcon } from 'lucide-react'
import { usePastJobs } from '@/api/jobs'
import { useToday } from '@/api/tasks'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { JobRecord } from '@/lib/tauri-bindings'
import { dateLabel } from '@/pages/tasks/dates'
import { Tile } from '../parts'
import { PastRun } from './PastRun'

const PAGE = 100

/** Runs of the same day together; they come sorted. */
function byDay(runs: JobRecord[]): { date: string; runs: JobRecord[] }[] {
  const days: { date: string; runs: JobRecord[] }[] = []
  for (const run of runs) {
    const last = days.at(-1)
    if (last?.date === run.date) last.runs.push(run)
    else days.push({ date: run.date, runs: [run] })
  }
  return days
}

export function PastRuns({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const looked = useDeferredValue(search.trim())
  const { data: runs } = usePastJobs(looked, limit)
  const today = useToday()

  return (
    <div className="flex flex-col gap-3">
      <header className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-0.5 text-sm text-primary hover:underline"
        >
          <ChevronLeftIcon className="size-4" />
          {t('monitor.jobs.title')}
        </button>
        <h1 className="text-[22px] font-semibold tracking-tight">
          {t('monitor.runs.title')}
        </h1>
        <div className="relative ms-auto w-64">
          <SearchIcon className="absolute start-2.5 top-2 size-4 text-muted-foreground" />
          <Input
            type="search"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={t('monitor.runs.search')}
            aria-label={t('monitor.runs.search')}
            className="h-8 bg-[var(--m-tile)] ps-8"
          />
        </div>
      </header>
      {runs?.length === 0 && (
        <p className="py-16 text-center text-sm text-[var(--m-muted)]">
          {looked === '' ? t('monitor.runs.none') : t('monitor.runs.notFound')}
        </p>
      )}
      {byDay(runs ?? []).map(day => (
        <section key={day.date}>
          <h2 className="px-3.5 pt-1 pb-1.5 text-xs text-[var(--m-muted)]">
            {day.date === today ? t('tasks.today') : dateLabel(day.date)}
          </h2>
          <Tile className="divide-y divide-[var(--m-line)] py-0">
            {day.runs.map(run => (
              <PastRun key={run.id} run={run} />
            ))}
          </Tile>
        </section>
      ))}
      {runs && runs.length >= limit && (
        <Button
          size="sm"
          variant="ghost"
          className="self-center"
          onClick={() => setLimit(limit + PAGE)}
        >
          {t('monitor.runs.older')}
        </Button>
      )}
    </div>
  )
}
