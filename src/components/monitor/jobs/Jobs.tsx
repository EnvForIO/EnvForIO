/**
 * The Jobs view of the Monitor page. It answers three questions at a
 * glance: which cards are free, how are my jobs, who is using them. Every
 * card is shown, coloured by whose it is. The rules are in `facts.ts`. From
 * here, too, the past runs, and the way to an ended job's result line.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useCardRequest } from '@/api/card-request'
import { useEndedJobs } from '@/api/jobs'
import { useMyNames } from '@/api/monitor'
import { useNow } from '@/hooks/useNow'
import { cn } from '@/lib/utils'
import type { MonitorTarget } from '@/lib/tauri-bindings'
import { useJobStore } from '@/store/job-store'
import { known, summary, useReadings } from '../readings'
import { AddMachine } from '../overview/AddMachine'
import { CARD_REQUEST_LINE } from './CardRequestLine'
import { CardRows } from './CardRows'
import { focusResult } from './ended'
import { myJobs, people, readCards } from './facts'
import { FreeNow } from './FreeNow'
import { MyJobs } from './MyJobs'
import { NoServers } from './NoServers'
import { PastRuns } from './PastRuns'
import { People } from './People'
import { foundIds } from './wish'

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
  const readings = useReadings(machines)
  const { data: myNames = [] } = useMyNames()
  const { data: ended = [], isFetching } = useEndedJobs()
  const { data: request } = useCardRequest()
  const [picked, setPicked] = useState<string | null>(null)
  const now = useNow(5000)
  const landOn = useJobStore(state => state.landOn)
  const landOnCards = useJobStore(state => state.landOnCards)
  const pastOpen = useJobStore(state => state.pastOpen)
  const asked = useJobStore(state => state.asked)
  const setPastOpen = useJobStore(state => state.setPastOpen)

  // Someone asked for an ended job from outside; it may be cleared by now.
  useEffect(() => {
    if (landOn === null || isFetching) return
    focusResult(landOn)
    useJobStore.getState().landed()
  }, [landOn, isFetching])
  useEffect(() => {
    if (!landOnCards || !request) return
    // At the top, so that the outlined GPUs below are in view as well.
    document.getElementById(CARD_REQUEST_LINE)?.scrollIntoView()
    useJobStore.getState().landed()
  }, [landOnCards, request])

  const cardsOf = (answered: boolean) =>
    readCards(
      readings
        .filter(r => r.answered === answered)
        .map(r => ({ target: r.target, history: r.samples })),
      myNames
    )
  const cards = cardsOf(true)
  const lastCards = cardsOf(false) // shown as such, never counted
  const sure = known(readings)
  // "None" is only true once every machine has answered.
  const unsure = sure === 'all' ? null : t(`monitor.unknown.${sure}`)
  // Then one block says why, instead of each that it knows nothing.
  const isSilent = sure === 'silent'
  // This PC and WSL never say whose a program is (see `facts.ts`).
  const isUntold = cards.some(c => c.target.kind !== 'ssh')
  const hasServers = cards.some(c => c.target.kind === 'ssh')
  const unsureWhose =
    unsure ??
    (isUntold
      ? t(`monitor.unknown.${hasServers ? 'whoseHere' : 'whose'}`)
      : null)

  // No server yet, and no run of one that was taken off again.
  const isFirstDay = ended.length === 0 && machines.every(m => m.kind !== 'ssh')

  const hasPeople = !isSilent && !isFirstDay
  // A request for free GPUs can be cancelled also while nothing answers.
  const hasSide = hasPeople || !!request

  if (pastOpen)
    return <PastRuns key={asked} onBack={() => setPastOpen(false)} />

  return (
    <div className="flex flex-col gap-2">
      <header className="page-head flex-wrap gap-x-3">
        <div className="page-title flex-1">
          <h1 className="type-page">{t('monitor.title')}</h1>
          {!isSilent && (
            <p className="truncate text-ui text-[var(--m-muted)]">
              {summary(readings, cards, t)}
            </p>
          )}
        </div>
        <div className="ms-auto flex items-center gap-2">
          {!isFirstDay && <AddMachine added={machines} />}
          {viewSwitch}
        </div>
      </header>
      {/* What is free and every GPU come first, side by side where there is
          room; the user's runs follow in the same view. */}
      <div
        className={cn(
          'grid grid-cols-1 items-start gap-2',
          hasSide && 'xl:grid-cols-[21rem_minmax(0,1fr)]'
        )}
      >
        {hasSide && (
          <div className="grid grid-cols-1 items-start gap-2 md:grid-cols-2 xl:grid-cols-1">
            <FreeNow
              cards={cards}
              readings={readings}
              unsure={unsure}
              onOpen={onOpen}
            />
            {hasPeople && (
              <People
                people={people(cards)}
                unsure={unsureWhose}
                picked={picked}
                onPick={setPicked}
              />
            )}
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-2">
          <CardRows
            machines={readings}
            cards={cards}
            lastCards={lastCards}
            picked={picked}
            found={foundIds(request?.found)}
            onOpen={onOpen}
            lead={isFirstDay && <NoServers machines={machines} />}
          />
          {!isFirstDay && (
            <MyJobs
              jobs={myJobs(cards)}
              ended={ended}
              unsure={unsureWhose}
              machines={machines}
              now={now}
              onOpen={onOpen}
            />
          )}
        </div>
      </div>
    </div>
  )
}
