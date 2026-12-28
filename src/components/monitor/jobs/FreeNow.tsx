/**
 * The cards free to use now, by machine and model. A row opens the machine.
 * Here the user asks to be told of free ones, and sees what came of it.
 */
import { useTranslation } from 'react-i18next'
import { BellIcon } from 'lucide-react'
import { useCardRequest } from '@/api/card-request'
import { Button } from '@/components/ui/button'
import type { MonitorTarget } from '@/lib/tauri-bindings'
import { bytes } from '../format'
import { gpuName } from '../machine'
import type { MachineReading } from '../readings'
import { useMachineLabel } from '../useMachineLabel'
import { AskForCards } from './AskForCards'
import { CardRequestLine } from './CardRequestLine'
import { freeCards, type Card } from './facts'
import { Panel, Row } from './Panel'
import { isWaiting } from './wish'

export function FreeNow({
  cards,
  readings,
  unsure,
  onOpen,
}: {
  cards: Card[]
  readings: MachineReading[]
  unsure: string | null // why "none" would say too much
  onOpen: (target: MonitorTarget) => void
}) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  const { data: request } = useCardRequest()
  const free = freeCards(cards)
  const hasServers = readings.some(r => r.target.kind === 'ssh')
  // One request at a time: while it waits, it is changed instead.
  const canAsk =
    hasServers && request !== undefined && !(request && isWaiting(request))
  return (
    <Panel
      title={t('monitor.jobs.free')}
      action={
        canAsk && (
          <AskForCards readings={readings} cards={cards}>
            <Button
              size="sm"
              variant="ghost"
              className="-me-2 h-7 gap-1.5 px-2 text-xs"
            >
              <BellIcon className="size-3.5" />
              {t('monitor.ask.title')}
            </Button>
          </AskForCards>
        )
      }
      lead={
        request && (
          <CardRequestLine
            request={request}
            readings={readings}
            cards={cards}
          />
        )
      }
      empty={free.length === 0 && (unsure ?? t('monitor.jobs.noneFree'))}
    >
      {free.map(group => (
        <Row key={group.id} onClick={() => onOpen(group.target)}>
          <span className="min-w-0 flex-1">
            {/* A long machine name gives way, never the card's number. */}
            <span className="flex gap-2 font-medium">
              <span className="truncate">{label(group.target)}</span>
              <span className="shrink-0">GPU {group.gpus.join(', ')}</span>
            </span>
            <span className="block truncate text-xs">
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
