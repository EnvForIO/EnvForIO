/** At the head of the one block there is while no server tells of runs. */
import { useTranslation } from 'react-i18next'
import type { MonitorTarget } from '@/lib/tauri-bindings'
import { AddMachine } from '../overview/AddMachine'

export function NoServers({ machines }: { machines: MonitorTarget[] }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
      <p className="min-w-60 flex-1 text-sm text-[var(--m-muted)]">
        {t('monitor.jobs.addServer')}
      </p>
      <AddMachine added={machines} isFirst />
    </div>
  )
}
