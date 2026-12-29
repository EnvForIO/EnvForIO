/**
 * What is said of a run, to change in the place where it was read: what it
 * showed, what it was to test, whether it worked, its page. Each is saved by
 * itself, as in Monitor. It closes with a click elsewhere, or when the
 * keyboard goes on.
 */
import { useEffect, useEffectEvent, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useChangeJob, useDismissEndedJobs } from '@/api/jobs'
import { RunCode } from '@/components/monitor/jobs/RunCode'
import { RunLink } from '@/components/monitor/jobs/RunLink'
import { OutcomePicker } from '@/components/monitor/jobs/RunMarks'
import { runTitle, shortText } from '@/components/monitor/jobs/run-title'
import { RunText } from '@/components/monitor/jobs/RunText'
import type { JobRecord } from '@/lib/tauri-bindings'

export function RunEdit({
  run,
  onClose,
}: {
  run: JobRecord
  onClose: () => void
}) {
  const { t } = useTranslation()
  const change = useChangeJob()
  const dismiss = useDismissEndedJobs()
  const box = useRef<HTMLDivElement>(null)

  const close = useEffectEvent(onClose)
  useEffect(() => {
    const stop = new AbortController()
    const leave = (e: Event) => {
      // While a button is pressed the page must not move: its click is next.
      if (e.type === 'focusin' && document.documentElement.matches(':active'))
        return
      // Gone by now is what this very click took away in here.
      const at = e.target as Node
      if (at.isConnected && !box.current?.contains(at)) close()
    }
    // Not the click that opened it.
    const timer = setTimeout(() => {
      for (const type of ['click', 'focusin'])
        document.addEventListener(type, leave, { signal: stop.signal })
    })
    return () => {
      clearTimeout(timer)
      stop.abort()
    }
  }, [])

  const saveResult = async (result: string) => {
    await change.mutateAsync({ id: run.id, change: { result } })
    // Answered, so it is no longer asked for on My Day and in Monitor.
    if (result !== '') await dismiss.mutateAsync([run.id])
  }

  return (
    <div
      ref={box}
      onKeyDown={e => e.key === 'Escape' && onClose()}
      className="min-w-0 flex-1"
    >
      <div className="-mx-2 -mt-1 flex flex-col">
        <RunText
          value={run.result}
          placeholder={t('monitor.runs.ask')}
          label={t('monitor.runs.askAbout', { name: runTitle(run, t) })}
          autoFocus
          onSave={saveResult}
        />
        <RunText
          value={run.aim}
          placeholder={t('monitor.runs.askAimEnded')}
          onSave={aim => change.mutateAsync({ id: run.id, change: { aim } })}
        />
        <div className="flex min-w-0 flex-wrap items-center">
          <OutcomePicker job={run} onPicked={() => dismiss.mutate([run.id])} />
          <RunLink job={run} />
        </div>
      </div>
      <RunCode run={run} />
      {run.short && (
        <p className="text-xs text-soon">{shortText(run.short, t)}</p>
      )}
    </div>
  )
}
