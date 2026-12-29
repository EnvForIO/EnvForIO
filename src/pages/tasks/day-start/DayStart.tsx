/**
 * The top of My Day: what happened since the user last worked, a line each
 * that opens to be answered in place, what submissions ask for, where they
 * stopped, and how long today is. Each part is there only when it has something to say; on a quiet day the tasks come first.
 */
import { useState } from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { useClearDayNews, useDayNews } from '@/api/day-start'
import { errorText } from '@/api/error-text'
import { useEndedJobs } from '@/api/jobs'
import { endedText, focusResult } from '@/components/monitor/jobs/ended'
import { EndedRun } from '@/components/monitor/jobs/EndedRun'
import { runTitle } from '@/components/monitor/jobs/run-title'
import { Button } from '@/components/ui/button'
import { useNow } from '@/hooks/useNow'
import type { DayNews, JobRecord } from '@/lib/tauri-bindings'
import { TodayHours } from '@/pages/plans/TodayHours'
import { MyDayLines } from '@/pages/submissions/around/MyDayLines'
import { MachinesLine } from './MachinesLine'
import { MovedDeadlineRow } from './MovedDeadlineRow'
import { sinceText } from './since'
import { useWhereStopped } from './use-where-stopped'
import { WhereStopped } from './WhereStopped'

const RUNS = 2 // in sight; more would push the tasks off the page

export function DayStart() {
  const { data: ended = [] } = useEndedJobs()
  const { data: news, isError } = useDayNews(ended.map(job => job.id))
  const stopped = useWhereStopped(news?.began)
  // A paper's deadline does not go with the news that cannot be read.
  if (!news) return isError ? <MyDayLines /> : null

  const runs = ended.filter(job => news.runIds.includes(job.id))
  const { since } = news
  const hasNews = since !== null && runs.length + news.deadlines.length > 0
  return (
    <>
      {hasNews ? (
        <News news={news} since={since} runs={runs} />
      ) : (
        <div className="mb-2 empty:hidden">
          <MachinesLine />
        </div>
      )}
      <MyDayLines />
      {stopped.length > 0 && <WhereStopped stopped={stopped} />}
      <TodayHours />
    </>
  )
}

/** One line until it is answered, so that the tasks stay in sight. */
function RunToAnswer({
  job,
  onAnswer,
}: {
  job: JobRecord
  onAnswer: () => void
}) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      onClick={onAnswer}
      className="group flex h-7 w-full items-baseline gap-3 rounded-sm text-start text-ui"
    >
      <span className="min-w-0 truncate">{runTitle(job, t)}</span>
      <span className="shrink-0 text-primary group-hover:underline">
        {t('monitor.runs.ask')}
      </span>
      <span className="ms-auto shrink-0 text-xs text-muted-foreground tabular-nums">
        {endedText(job, t)}
      </span>
    </button>
  )
}

function News({
  news,
  since,
  runs,
}: {
  news: DayNews
  since: number
  runs: JobRecord[]
}) {
  const { t } = useTranslation()
  const now = useNow()
  const clear = useClearDayNews()
  const [showAll, setShowAll] = useState(false)
  const [answering, setAnswering] = useState<number | null>(null)
  const shown = showAll ? runs : runs.slice(0, RUNS)
  const more = runs.length - shown.length

  const clearThese = (these: number[], projects: number[]) =>
    clear.mutate(
      { runs: these, projects },
      {
        onSuccess: () => {
          if (these.length > 0)
            toast(t('tasks.start.cleared', { count: these.length }))
        },
        onError: error => toast.error(errorText(error)),
      }
    )

  return (
    <section className="mb-1">
      <div className="flex min-h-7 flex-wrap items-center gap-x-3">
        <h2 className="text-ui font-semibold">{sinceText(since, now, t)}</h2>
        {more > 0 && (
          <button
            type="button"
            onClick={() => setShowAll(true)}
            className="rounded-sm text-xs text-primary hover:underline"
          >
            {t('tasks.start.more', { count: more })}
          </button>
        )}
        <div className="ms-auto flex items-center gap-2">
          <MachinesLine />
          <Button
            size="sm"
            variant="ghost"
            className="-me-2 h-7 px-2 text-xs"
            title={t('tasks.start.clearHint')}
            disabled={clear.isPending}
            onClick={() =>
              clearThese(
                runs.map(job => job.id),
                news.deadlines.map(moved => moved.projectId)
              )
            }
          >
            {t('tasks.start.clear')}
          </Button>
        </div>
      </div>
      {shown.map(job =>
        job.id === answering ? (
          // A run has room around it of its own; its text keeps the edge.
          <div key={job.id} className="-mx-2">
            <EndedRun job={job} onClear={() => clearThese([job.id], [])} />
          </div>
        ) : (
          <RunToAnswer
            key={job.id}
            job={job}
            onAnswer={() => {
              flushSync(() => setAnswering(job.id))
              focusResult(job.id)
            }}
          />
        )
      )}
      {news.deadlines.map(moved => (
        <MovedDeadlineRow key={moved.projectId} moved={moved} />
      ))}
    </section>
  )
}
