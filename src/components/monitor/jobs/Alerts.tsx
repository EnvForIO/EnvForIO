/**
 * Which machines tell the user when a job of theirs ends. Only SSH
 * machines: on this PC and in WSL the user's jobs cannot be told.
 */
import { useTranslation } from 'react-i18next'
import { BellIcon, BellOffIcon } from 'lucide-react'
import { toast } from 'sonner'
import { useAlertMachines, useSetMachineAlerts } from '@/api/jobs'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { MonitorTarget } from '@/lib/tauri-bindings'
import { targetId } from '../machine'
import { useMachineLabel } from '../useMachineLabel'

export function Alerts({ machines }: { machines: MonitorTarget[] }) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  const { data: alerts = [] } = useAlertMachines()
  const setAlerts = useSetMachineAlerts()
  const servers = machines.filter(m => m.kind === 'ssh')
  if (servers.length === 0) return null
  const on = new Set(alerts.map(targetId))
  const Icon = on.size > 0 ? BellIcon : BellOffIcon

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="sm"
          variant="ghost"
          className="h-6 gap-1.5 px-2 text-xs text-[var(--m-muted)]"
        >
          <Icon className="size-3.5" />
          {on.size > 0
            ? t('monitor.alerts.on', { count: on.size })
            : t('monitor.alerts.off')}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{t('monitor.alerts.menu')}</DropdownMenuLabel>
        {servers.map(target => (
          <DropdownMenuCheckboxItem
            key={targetId(target)}
            checked={on.has(targetId(target))}
            onSelect={e => e.preventDefault()} // stay open to pick several
            onCheckedChange={checked =>
              setAlerts.mutate(
                { target, on: checked },
                { onError: e => toast.error(String(e)) }
              )
            }
          >
            {label(target)}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
