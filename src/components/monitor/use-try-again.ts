/**
 * Tries the machines that do not answer now, not at their next turn.
 * `isTrying` until each of them has answered or failed once more.
 */
import { useState } from 'react'
import { commands, type MonitorTarget } from '@/lib/tauri-bindings'
import { useMonitorStore } from '@/store/monitor-store'
import { targetId } from './machine'

export function useTryAgain(machines: MonitorTarget[]) {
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
  return {
    isTrying,
    again: () => void again().catch(() => setTriedAt(0)),
  }
}
