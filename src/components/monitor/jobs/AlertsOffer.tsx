/**
 * Offers alerts for the servers the user has jobs on: one line for all of
 * them, not one under every job, and never again for a server once it was
 * answered with "Not now". The bell above the jobs stays the way to it.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BellIcon } from 'lucide-react'
import { toast } from 'sonner'
import { useAlertMachines, useSetMachineAlerts } from '@/api/jobs'
import { errorText } from '@/api/papers'
import type { MonitorTarget } from '@/lib/tauri-bindings'
import { targetId } from '../machine'
import { useMachineLabel } from '../useMachineLabel'
import { QUIET_BUTTON } from './RunMarks'
import { inRow } from '@/i18n/words'

const KEY = 'monitor-alerts-not-now'

function refused(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(saved) ? saved.map(String) : []
  } catch {
    return [] // only a convenience: offered once more
  }
}

/** `servers`: those with a job of the user's running, each once. */
export function AlertsOffer({ servers }: { servers: MonitorTarget[] }) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  const { data: alerts } = useAlertMachines()
  const setAlerts = useSetMachineAlerts()
  const [notNow, setNotNow] = useState(refused)
  if (alerts === undefined) return null
  const answered = new Set([...alerts.map(targetId), ...notNow])
  const offered = servers.filter(s => !answered.has(targetId(s)))
  if (offered.length === 0) return null

  const accept = async () => {
    try {
      for (const target of offered) {
        await setAlerts.mutateAsync({ target, on: true })
      }
    } catch (e) {
      toast.error(errorText(e))
    }
  }
  const refuse = () => {
    const all = [...notNow, ...offered.map(targetId)]
    setNotNow(all)
    try {
      localStorage.setItem(KEY, JSON.stringify(all))
    } catch {
      // Not remembered: offered again next time.
    }
  }

  return (
    <div className="mx-2 my-1 flex flex-wrap items-center gap-x-1 rounded-md bg-muted px-2 py-0.5 text-xs text-[var(--m-muted)]">
      <BellIcon className="me-1 size-3.5 shrink-0" />
      <span className="me-1">
        {t('monitor.alerts.offer', {
          // Longer than a line with more; the bell above has their names.
          machines:
            offered.length > 2
              ? t('monitor.alerts.servers', { count: offered.length })
              : inRow(...offered.map(label)),
        })}
      </span>
      <button
        type="button"
        disabled={setAlerts.isPending}
        onClick={() => void accept()}
        className={`${QUIET_BUTTON} font-semibold text-primary`}
      >
        {t('monitor.alerts.accept')}
      </button>
      <button type="button" onClick={refuse} className={QUIET_BUTTON}>
        {t('monitor.alerts.notNow')}
      </button>
    </div>
  )
}
