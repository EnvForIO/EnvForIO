/**
 * The overview: every machine the user added, as coarse tiles, under one
 * line that sums up the ones that answered (the same as on Runs) and says how
 * many did not. Click a tile for its detail.
 */
import { useTranslation } from 'react-i18next'
import { useMyNames } from '@/api/monitor'
import type { MonitorTarget } from '@/lib/tauri-bindings'
import { readCards } from '../jobs/facts'
import { targetId } from '../machine'
import { StatusPill } from '../parts'
import { summary, useReadings } from '../readings'
import { TryAgain } from '../TryAgain'
import { AddMachine } from './AddMachine'
import { MachineTile } from './MachineTile'

export function Overview({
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
  const online = readings.filter(r => r.answered)
  const { data: myNames = [] } = useMyNames()
  const cards = readCards(
    online.map(r => ({ target: r.target, history: r.samples })),
    myNames
  )
  const attention = online.filter(r => r.state === 'attention').length

  return (
    <div className="flex flex-col gap-2">
      <header className="page-head flex-wrap gap-x-3">
        <div className="page-title flex-1">
          <h1 className="type-page">{t('monitor.title')}</h1>
          <p className="truncate text-ui text-[var(--m-muted)]">
            {summary(readings, cards, t)}
          </p>
        </div>
        <div className="ms-auto flex items-center gap-2">
          {readings.some(r => r.state === 'unreachable') && (
            <TryAgain machines={machines} />
          )}
          {attention > 0 ? (
            <StatusPill
              status="attention"
              text={t('monitor.needAttention', { count: attention })}
            />
          ) : (
            // All is well only once all have answered.
            online.length === machines.length && (
              // The tiles say so too; beside another window the line at the
              // left needs the room.
              <span className="max-[1100px]:hidden">
                <StatusPill status="normal" text={t('monitor.allNormal')} />
              </span>
            )
          )}
          <AddMachine added={machines} />
          {viewSwitch}
        </div>
      </header>
      <div
        className="grid grid-cols-[repeat(auto-fit,minmax(17rem,1fr))] gap-2"
        // A few machines fill the page, one alone does not.
        style={{ maxWidth: `${readings.length * 36}rem` }}
      >
        {readings.map(reading => (
          <MachineTile
            key={targetId(reading.target)}
            reading={reading}
            onOpen={() => onOpen(reading.target)}
          />
        ))}
      </div>
    </div>
  )
}
