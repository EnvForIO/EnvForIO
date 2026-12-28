/**
 * Tries the machines that do not answer now, not at their next turn. It says
 * so until each of them has answered or failed once more.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { commands, type MonitorTarget } from '@/lib/tauri-bindings'
import { useMonitorStore } from '@/store/monitor-store'
import { targetId } from './machine'

export function TryAgain({ machines }: { machines: MonitorTarget[] }) {
  const { t } = useTranslation()
  const failedAt = useMonitorStore(state => state.failedAt)
  const [triedAt, setTriedAt] = useState(0) // ms; Infinity while asking
  const isTrying = machines.some(
    m => (failedAt[targetId(m)] ?? Infinity) < triedAt
  )

  const again = async () => {
    setTriedAt(Infinity)
    await commands.monitorRetry()
    setTriedAt(Date.now())
  }
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={isTrying}
      onClick={() => void again().catch(() => setTriedAt(0))}
    >
      {isTrying ? t('monitor.trying') : t('monitor.tryAgain')}
    </Button>
  )
}
