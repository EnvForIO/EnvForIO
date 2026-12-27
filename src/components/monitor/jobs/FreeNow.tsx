/** The cards free to use now, by machine and model. A row opens the machine. */
import { useTranslation } from 'react-i18next'
import type { MonitorTarget } from '@/lib/tauri-bindings'
import { bytes } from '../format'
import { gpuName } from '../machine'
import { useMachineLabel } from '../useMachineLabel'
import type { FreeCards } from './facts'
import { Panel, Row } from './Panel'

export function FreeNow({
  free,
  onOpen,
}: {
  free: FreeCards[]
  onOpen: (target: MonitorTarget) => void
}) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  return (
    <Panel
      title={t('monitor.jobs.free')}
      empty={free.length === 0 && t('monitor.jobs.noneFree')}
    >
      {free.map(group => (
        <Row key={group.id} onClick={() => onOpen(group.target)}>
          <span className="min-w-0 flex-1">
            {/* A long machine name gives way, never the card's number. */}
            <span className="flex gap-2 font-medium">
              <span className="truncate">{label(group.target)}</span>
              <span className="shrink-0">GPU {group.gpus.join(', ')}</span>
            </span>
            <span className="block truncate text-xs text-[var(--m-muted)]">
              {t('monitor.jobs.memoryFree', {
                count: group.gpus.length,
                name: gpuName(group.name),
                free: bytes(group.memoryFree),
              })}
            </span>
          </span>
        </Row>
      ))}
    </Panel>
  )
}
