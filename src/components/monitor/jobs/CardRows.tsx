/**
 * Every machine's cards, coloured by whose they are rather than by load:
 * blue is the user's, grey someone else's, dashed is memory held without
 * computing, green is free. The number is the card's use.
 */
import { useTranslation } from 'react-i18next'
import type { MonitorTarget } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { bytes, percent } from '../format'
import { gpuName, targetId, type Status } from '../machine'
import { Tile } from '../parts'
import { useMachineLabel } from '../useMachineLabel'
import { ME, UNKNOWN, type Card, type CardState } from './facts'

const LOOK: Record<CardState, string> = {
  mine: 'border-primary bg-primary text-primary-foreground',
  other: 'border-transparent bg-[var(--m-taken)]',
  held: 'border-dashed border-[var(--m-muted)] text-[var(--m-muted)]',
  free: 'border-[var(--m-free-line)] bg-[var(--m-free)]',
}
const STATES: CardState[] = ['mine', 'other', 'held', 'free']

function CardBlock({ card, outlined }: { card: Card; outlined: boolean }) {
  const { t } = useTranslation()
  const { gpu, state, programs } = card
  const owners = [...new Set(programs.map(p => p.owner))]
  const name = (owner: string) =>
    owner === ME ? t('monitor.jobs.you') : owner || t('monitor.otherUser')
  // The user's own name first: it is what the blue stands for.
  const first = owners.includes(ME) ? ME : owners[0]
  const text =
    first === undefined
      ? t(`monitor.jobs.short.${state}`)
      : first === UNKNOWN
        ? t('monitor.jobs.short.unknown')
        : name(first)
  const about = [
    `GPU ${gpu.index}, ${gpuName(gpu.name)}`,
    t(`monitor.jobs.state.${state}`),
    owners.map(name).join(', '),
    t('monitor.jobs.memoryOf', {
      used: bytes(gpu.memoryUsed ?? 0),
      total: bytes(gpu.memoryTotal ?? 0),
    }),
  ]
    .filter(Boolean)
    .join('\n')

  return (
    <div
      title={about}
      className={cn(
        'flex h-12 min-w-0 flex-col items-center justify-center rounded-[5px] border px-1 text-[11px] leading-tight tabular-nums',
        LOOK[state],
        outlined && 'outline-2 outline-offset-1 outline-foreground'
      )}
    >
      <span className="max-w-full truncate">
        {text}
        {owners.length > 1 && ` +${owners.length - 1}`}
      </span>
      <span>{gpu.usage === null ? '–' : percent(gpu.usage)}</span>
    </div>
  )
}

export function CardRows({
  machines,
  cards,
  picked,
  onOpen,
}: {
  machines: { target: MonitorTarget; state: Status }[]
  cards: Card[]
  picked: string | null
  onOpen: (target: MonitorTarget) => void
}) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  const rows = machines
    .map(m => ({
      ...m,
      id: targetId(m.target),
      cards: cards.filter(c => targetId(c.target) === targetId(m.target)),
      down: m.state === 'connecting' || m.state === 'unreachable',
    }))
    .filter(row => row.cards.length > 0 || row.down)
  if (rows.length === 0) return null

  return (
    <Tile>
      <div className="mb-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--m-muted)]">
        {STATES.map(state => (
          <span key={state} className="flex items-center gap-1.5">
            <span
              className={cn('size-2.5 rounded-[3px] border', LOOK[state])}
            />
            {t(`monitor.jobs.state.${state}`)}
          </span>
        ))}
      </div>
      {rows.map(row => (
        <div
          key={row.id}
          className="grid grid-cols-[9rem_minmax(0,1fr)] items-center gap-3 py-2"
        >
          <button
            type="button"
            onClick={() => onOpen(row.target)}
            className="min-w-0 rounded-sm text-start text-sm hover:underline"
          >
            <span className="block truncate font-medium">
              {label(row.target)}
            </span>
          </button>
          {row.down ? (
            <span className="text-xs text-[var(--m-muted)]">
              {t(`monitor.status.${row.state}`)}
            </span>
          ) : (
            <div className="grid grid-cols-8 gap-1.5">
              {row.cards.map(card => (
                <CardBlock
                  key={card.id}
                  card={card}
                  outlined={
                    picked !== null &&
                    card.programs.some(p => p.owner === picked)
                  }
                />
              ))}
            </div>
          )}
        </div>
      ))}
    </Tile>
  )
}
