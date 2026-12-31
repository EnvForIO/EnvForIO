/** A machine on the GPUs card: its name, how many of its GPUs are free, and a
 *  block for each GPU, coloured by whose it is as in Monitor. */
import { useTranslation } from 'react-i18next'
import type { Card, CardState } from '@/components/monitor/jobs/facts'
import { gpuSummary } from '@/components/monitor/machine'
import { useSilence } from '@/components/monitor/silence-text'
import { useMachineLabel } from '@/components/monitor/useMachineLabel'
import { inText, moment } from '@/lib/day-label'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import type { Line } from './at-a-glance'
import { named } from '@/i18n/words'

const BLOCK: Record<CardState, string> = {
  mine: 'bg-mine',
  other: 'bg-(--duo-taken)',
  held: 'bg-(--duo-taken)',
  free: 'bg-(--duo-free)',
}

export function MachineLine({
  line,
  onOpen,
}: {
  line: Line
  onOpen: () => void
}) {
  const { t } = useTranslation()
  const { why, since } = useSilence()
  const { reading, cards, free, isCurrent } = line
  const name = useMachineLabel()(line.target)
  const isSilent = reading.state === 'unreachable'
  const lastAt = reading.last?.atMs

  const numbers = (state: string, of: Card[]) =>
    of.length > 0 && named(state, `GPU ${of.map(c => c.gpu.index).join(', ')}`)
  const where = (state: 'free' | 'mine') =>
    numbers(
      t(`monitor.jobs.state.${state}`),
      cards.filter(c => c.state === state)
    )
  const more = isCurrent
    ? [gpuSummary(cards.map(c => c.gpu)), where('free'), where('mine')]
    : isSilent
      ? [why(reading), since(reading)]
      : [since(reading)]

  return (
    <button
      type="button"
      {...tip([name, ...more].filter(Boolean).join('\n'))}
      onClick={onOpen}
      className="block w-full rounded-lg px-2 py-1 text-start hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    >
      <span className="flex items-baseline gap-2">
        <span className="min-w-0 flex-1 truncate">{name}</span>
        <span
          className={cn(
            'shrink-0 text-xs tabular-nums',
            isSilent
              ? 'font-medium text-soon'
              : isCurrent && free > 0
                ? 'font-medium text-finished'
                : 'text-muted-foreground'
          )}
        >
          {isCurrent
            ? t('duo.gpus.freeOf', { free, all: cards.length })
            : t(isSilent ? 'monitor.status.unreachable' : 'duo.gpus.reading')}
        </span>
      </span>
      {cards.length > 0 && (
        <span className="flex items-center gap-2 py-1">
          <span
            className={cn(
              'flex min-w-0 flex-1 flex-wrap gap-1',
              !isCurrent && 'opacity-60 grayscale'
            )}
          >
            {cards.map(card => (
              <span
                key={card.id}
                className={cn('h-2.5 w-4 rounded-[3px]', BLOCK[card.state])}
              />
            ))}
          </span>
          {!isCurrent && lastAt !== undefined && (
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {t('monitor.glance.asOf', { at: inText(moment(lastAt)) })}
            </span>
          )}
        </span>
      )}
    </button>
  )
}
