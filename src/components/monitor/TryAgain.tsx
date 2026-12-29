/**
 * Tries the machines that do not answer now, not at their next turn.
 */
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import type { MonitorTarget } from '@/lib/tauri-bindings'
import { useTryAgain } from './use-try-again'

export function TryAgain({ machines }: { machines: MonitorTarget[] }) {
  const { t } = useTranslation()
  const { isTrying, again } = useTryAgain(machines)
  return (
    <Button size="sm" variant="outline" disabled={isTrying} onClick={again}>
      {isTrying ? t('monitor.trying') : t('monitor.tryAgain')}
    </Button>
  )
}
