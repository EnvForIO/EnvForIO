/**
 * The first line of My Day for people with servers: "2 running, 1 ended,
 * 3 GPUs free" and when that was read. It opens Monitor. It reads no
 * machine itself (see `glance`).
 */
import { useTranslation } from 'react-i18next'
import {
  useAlertMachines,
  useEndedJobs,
  useLastReadings,
  useRunningJobs,
} from '@/api/jobs'
import { useMachines, useMyNames } from '@/api/monitor'
import { moment } from '@/components/monitor/jobs/ended'
import { glance } from '@/components/monitor/jobs/glance'
import { useJobStore } from '@/store/job-store'
import { useMonitorStore } from '@/store/monitor-store'
import { useUIStore } from '@/store/ui-store'

export function MachinesLine() {
  const { t } = useTranslation()
  const history = useMonitorStore(state => state.history)
  const errors = useMonitorStore(state => state.errors)
  const openPage = useUIStore(state => state.openPage)
  const { data: machines = [] } = useMachines()
  useLastReadings(machines.some(m => m.kind !== 'local'))
  const { data: myNames = [] } = useMyNames()
  const { data: alerts = [] } = useAlertMachines()
  const { data: running = [] } = useRunningJobs(60_000)
  const { data: endedJobs = [] } = useEndedJobs()

  const said = glance({
    machines,
    history,
    errors,
    myNames,
    alerts,
    running,
    ended: endedJobs,
  })
  if (!said) return null
  // Without the GPUs beside it, "2 ended" alone would not say what ended.
  const spelled = said.free === 0
  const ended = spelled && said.running === 0 ? 'endedJobs' : 'ended'
  const parts = [
    said.running > 0 &&
      t(`monitor.glance.${spelled ? 'runningJobs' : 'running'}`, {
        count: said.running,
      }),
    said.ended > 0 && t(`monitor.glance.${ended}`, { count: said.ended }),
    said.free > 0 && t('monitor.glance.free', { count: said.free }),
  ]

  return (
    <button
      type="button"
      onClick={() => {
        useJobStore.getState().setPastOpen(false)
        openPage('monitor')
      }}
      className="group mt-0.5 flex items-baseline gap-2 rounded-sm text-sm tabular-nums"
    >
      <span className="group-hover:underline">
        {parts.filter(Boolean).join(', ')}
      </span>
      {said.at !== null && (
        <span className="text-xs text-muted-foreground">
          {t('monitor.glance.asOf', { at: moment(said.at) })}
        </span>
      )}
    </button>
  )
}
