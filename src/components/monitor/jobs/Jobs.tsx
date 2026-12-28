/**
 * The Jobs view of the Monitor page. It answers three questions at a
 * glance: how are my jobs, which cards are free, who is using them. Every
 * card follows, coloured by whose it is. The rules are in `facts.ts`. From
 * here, too, the past runs, and the way to an ended job's result line.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useEndedJobs } from '@/api/jobs'
import { useMyNames } from '@/api/monitor'
import { useNow } from '@/hooks/useNow'
import type { MonitorTarget } from '@/lib/tauri-bindings'
import { useJobStore } from '@/store/job-store'
import { useMonitorStore } from '@/store/monitor-store'
import { status, targetId } from '../machine'
import { AddMachine } from '../overview/AddMachine'
import { CardRows } from './CardRows'
import { resultLineId } from './ended'
import { freeCards, myJobs, people, readCards } from './facts'
import { FreeNow } from './FreeNow'
import { MyJobs } from './MyJobs'
import { PastRuns } from './PastRuns'
import { People } from './People'

/** Older readings (kept from the last visit, or a stuck connection) say
 *  nothing about which card is free now. */
const STALE_MS = 15_000

export function Jobs({
  machines,
  onOpen,
  viewSwitch,
}: {
  machines: MonitorTarget[]
  onOpen: (target: MonitorTarget) => void
  viewSwitch: React.ReactNode
}) {
  const { t } = useTranslation()
  const history = useMonitorStore(state => state.history)
  const errors = useMonitorStore(state => state.errors)
  const { data: myNames = [] } = useMyNames()
  const { data: ended = [], isFetching } = useEndedJobs()
  const [picked, setPicked] = useState<string | null>(null)
  const now = useNow(5000)
  const landOn = useJobStore(state => state.landOn)
  const pastOpen = useJobStore(state => state.pastOpen)
  const setPastOpen = useJobStore(state => state.setPastOpen)

  // Someone asked for an ended job from outside; it may be cleared by now.
  useEffect(() => {
    if (landOn === null || isFetching) return
    document.getElementById(resultLineId(landOn))?.focus()
    useJobStore.getState().landed()
  }, [landOn, isFetching])

  const states = machines.map(target => {
    const id = targetId(target)
    const samples = history[id] ?? []
    const last = samples.at(-1)
    const fresh = last && now - last.atMs < STALE_MS ? last : undefined
    return { target, samples, state: status(fresh, errors[id]) }
  })
  const online = states.filter(
    m => m.state !== 'connecting' && m.state !== 'unreachable'
  )
  const cards = readCards(
    online.map(m => ({ target: m.target, history: m.samples })),
    myNames
  )

  if (pastOpen) return <PastRuns onBack={() => setPastOpen(false)} />

  return (
    <div className="flex flex-col gap-3">
      <header className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">
            {t('monitor.jobs.title')}
          </h1>
          <p className="text-xs text-[var(--m-muted)]">
            {t('monitor.jobs.summary', {
              online: online.length,
              total: machines.length,
              gpus: t('monitor.jobs.cards', { count: cards.length }),
              free: cards.filter(c => c.state === 'free').length,
            })}
          </p>
        </div>
        <div className="ms-auto flex items-center gap-2">
          <AddMachine added={machines} />
          {viewSwitch}
        </div>
      </header>
      <MyJobs
        jobs={myJobs(cards)}
        ended={ended}
        machines={machines}
        now={now}
        onOpen={onOpen}
      />
      <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
        <FreeNow free={freeCards(cards)} onOpen={onOpen} />
        <People people={people(cards)} picked={picked} onPick={setPicked} />
      </div>
      <CardRows
        machines={states}
        cards={cards}
        picked={picked}
        onOpen={onOpen}
      />
    </div>
  )
}
