/**
 * The servers in one line at the start of My Day: "1 to answer, 2 running,
 * 3 GPUs free" and when that was read, and the request for free GPUs. It
 * opens Monitor, where all runs to answer are, also older ones and those
 * cleared from My Day. It reads no machine itself (see `glance`).
 */
import { useTranslation } from 'react-i18next'
import { useCardRequest } from '@/api/card-request'
import {
  useAlertMachines,
  useEndedJobs,
  useLastReadings,
  useRunningJobs,
} from '@/api/jobs'
import { useMachines, useMyNames } from '@/api/monitor'
import { fullMoment, inText, moment } from '@/lib/day-label'
import { glance } from '@/components/monitor/jobs/glance'
import { isWaiting } from '@/components/monitor/jobs/wish'
import { useMachineLabel } from '@/components/monitor/useMachineLabel'
import { useJobStore } from '@/store/job-store'
import { useMonitorStore } from '@/store/monitor-store'
import { tip } from '@/lib/tip'
import { inRow } from '@/i18n/words'

const NOTHING = { running: 0, ended: 0, free: 0, at: null }

export function MachinesLine() {
  const { t } = useTranslation()
  const label = useMachineLabel()
  const history = useMonitorStore(state => state.history)
  const errors = useMonitorStore(state => state.errors)
  const { data: machines = [] } = useMachines()
  useLastReadings(machines.some(m => m.kind !== 'local'))
  const { data: myNames = [] } = useMyNames()
  const { data: alerts = [] } = useAlertMachines()
  const { data: running = [] } = useRunningJobs(60_000)
  const { data: endedJobs = [] } = useEndedJobs()
  const { data: request } = useCardRequest()

  const told = glance({
    machines,
    history,
    errors,
    myNames,
    alerts,
    running,
    ended: endedJobs,
  })
  const said = told ?? NOTHING
  // Without the GPUs beside it, "2 running" alone would not say what runs.
  const spelled = said.free === 0
  const parts = [
    said.ended > 0 && t('tasks.start.toAnswerRuns', { count: said.ended }),
    said.running > 0 &&
      t(`monitor.glance.${spelled ? 'runningJobs' : 'running'}`, {
        count: said.running,
      }),
    // Those found are among them.
    said.free > 0 &&
      !request?.found &&
      t('monitor.glance.free', { count: said.free }),
    request &&
      isWaiting(request) &&
      t('monitor.glance.waiting', { count: request.wish.count }),
    request?.found &&
      t('monitor.glance.found', {
        count: request.found.cards.length,
        machine: label(request.found.server),
      }),
  ].filter(Boolean)
  if (parts.length === 0) return null

  return (
    <button
      type="button"
      onClick={() => useJobStore.getState().showMonitor()}
      className="group flex items-baseline gap-2 rounded-sm text-xs text-muted-foreground tabular-nums"
    >
      <span className="inline-block text-primary group-hover:underline first-letter:uppercase">
        {inRow(...parts)}
      </span>
      {said.at !== null && (
        <span {...tip(fullMoment(said.at))}>
          {t('monitor.glance.asOf', { at: inText(moment(said.at)) })}
        </span>
      )}
    </button>
  )
}
