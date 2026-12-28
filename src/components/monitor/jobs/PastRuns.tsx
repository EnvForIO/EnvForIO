/**
 * Past runs: every ended job with what it showed, newest first, by day. The
 * search looks in the title, the result, the script, the machine, the idea
 * and the link. One run at a time is open to be changed; one that a link
 * leads to is open from the start and in view.
 */
import { BarCrumbs } from '@/components/layout/BarCrumbs'
import { useDeferredValue, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SearchIcon } from 'lucide-react'
import { EVERY_RUN, usePastJobs } from '@/api/jobs'
import { DayText } from '@/components/DayText'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty'
import type { JobRecord } from '@/lib/tauri-bindings'
import { useJobStore } from '@/store/job-store'
import { Tile } from '../parts'
import { PastFilters } from './PastFilters'
import { PastRun } from './PastRun'

const PAGE = 100

const rowId = (run: number) => `past-run-${run}`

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
  const [picked, setPicked] = useState(EVERY_RUN)
  const openRun = useJobStore(state => state.openRun)
  const setOpenRun = useJobStore(state => state.setOpenRun)
  const looked = useDeferredValue(search.trim())
  const filter = { ...picked, search: looked, keep: openRun }
  const isEvery = looked === '' && !Object.values(picked).some(Boolean)
  const { data: runs } = usePastJobs(filter, limit)

  // The run that is open at the start, once it is there.
  const toSee = useRef(openRun)
  useEffect(() => {
    if (!runs || toSee.current === null) return
    const row = document.getElementById(rowId(toSee.current))
    toSee.current = null
    row?.scrollIntoView({ block: 'start' })
    // Its empty result line may have it already.
    if (document.activeElement === document.body)
      row?.querySelector('button')?.focus({ preventScroll: true })
  }, [runs])

  const toggle = (id: number) => {
    // An old run made the list longer than asked: it stays so without it.
    if (runs && runs.length > limit) setLimit(runs.length)
    setOpenRun(openRun === id ? null : id)
  }

  return (
    <div className="flex flex-col gap-2">
      <BarCrumbs
        above={t('monitor.title')}
        here={t('monitor.runs.title')}
        onUp={onBack}
      />
      <header className="page-head flex-wrap gap-x-3">
        <h1 className="type-page">{t('monitor.runs.title')}</h1>
        <label className="field ms-auto h-8! w-64 gap-2">
          <SearchIcon className="size-4 shrink-0 text-muted-foreground" />
          <input
            type="search"
            value={search}
            onChange={e => {
              setSearch(e.target.value)
              setOpenRun(null)
            }}
            placeholder={t('monitor.runs.search')}
            aria-label={t('monitor.runs.search')}
            className="min-w-0 flex-1 bg-transparent text-ui outline-none placeholder:text-muted-foreground"
          />
        </label>
      </header>
      {(!isEvery || (runs?.length ?? 0) > 0) && (
        <PastFilters
          filter={picked}
          onChange={change => {
            setPicked({ ...picked, ...change })
            setOpenRun(null)
          }}
        />
      )}
      {runs?.length === 0 && (
        <EmptyState
          inFlow
          title={isEvery ? t('monitor.runs.none') : t('monitor.runs.notFound')}
        />
      )}
      {runs && runs.length > 0 && (
        <Tile className="overflow-hidden px-0 pt-1 pb-3">
          {byDay(runs).map(day => (
            <section key={day.date}>
              <h2 className="px-(--page-pad) pt-4 pb-1 text-xs font-semibold text-[var(--m-muted)]">
                <DayText date={day.date} />
              </h2>
              {day.runs.map(run => (
                <PastRun
                  key={run.id}
                  id={rowId(run.id)}
                  run={run}
                  isOpen={openRun === run.id}
                  onToggle={() => toggle(run.id)}
                />
              ))}
            </section>
          ))}
        </Tile>
      )}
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
