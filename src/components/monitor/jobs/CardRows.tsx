/**
 * Every machine's cards, coloured by whose they are rather than by load:
 * the accent is the user's, a tint of it someone else's, amber is memory held
 * without computing, green is free. The number is the card's use. A machine that has
 * not answered says why, over its last reading without colour.
 *
 * Pointing at a card says more (`GpuCard`). By keyboard each machine's cards
 * are one Tab stop: Left and Right move, and say it at once; Enter opens the
 * machine.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { HoverCard, useHoverCard } from '@/components/ui/hover-card'
import { isMovedByKey } from '@/lib/moved-by-key'
import type { MonitorTarget } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { percent } from '../format'
import { GpuCard } from '../GpuCard'
import { gpuTitle, targetId } from '../machine'
import { Tile } from '../parts'
import type { MachineReading } from '../readings'
import { useSilence } from '../silence-text'
import { TryAgain } from '../TryAgain'
import { useMachineLabel } from '../useMachineLabel'
import { ME, UNKNOWN, type Card, type CardState } from './facts'
import { inRow, together } from '@/i18n/words'

const LOOK: Record<CardState, string> = {
  mine: 'border-transparent bg-mine text-mine-foreground',
  other: 'border-transparent bg-[var(--m-taken)]',
  held: 'border-transparent bg-[var(--m-held)]',
  free: 'border-transparent bg-[var(--m-free)]',
}
const STATES: CardState[] = ['mine', 'other', 'held', 'free']

function CardBlock({
  card,
  outlined,
  ...props
}: React.ComponentProps<'button'> & { card: Card; outlined: boolean }) {
  const { t } = useTranslation()
  const { gpu, state, programs } = card
  const owners = [...new Set(programs.map(p => p.owner))]
  const name = (owner: string) =>
    owner === ME ? t('monitor.jobs.you') : owner || t('monitor.otherUser')
  // The user's own name first: it is what the accent stands for.
  const first = owners.includes(ME) ? ME : owners[0]
  const text =
    first === undefined
      ? t(`monitor.jobs.short.${state}`)
      : first === UNKNOWN
        ? t('monitor.jobs.short.unknown')
        : name(first)

  return (
    <button
      type="button"
      aria-label={inRow(gpuTitle(gpu), t(`monitor.jobs.state.${state}`))}
      data-no-tip // the card says it all
      {...props}
      className={cn(
        'flex h-12 min-w-0 flex-col items-center justify-center rounded-md border px-0.5 text-2xs leading-tight tabular-nums',
        LOOK[state],
        outlined && 'outline-2 outline-offset-1 outline-foreground'
      )}
    >
      <span className="max-w-full truncate font-medium">
        {text}
        {owners.length > 1 && ` +${owners.length - 1}`}
      </span>
      <span>{gpu.usage === null ? '–' : percent(gpu.usage)}</span>
    </button>
  )
}

/** One machine's cards: one Tab stop, the arrows move among them. */
function MachineCards({
  name,
  cards,
  picked,
  found,
  hover,
  onOpen,
}: {
  name: string
  cards: Card[]
  picked: string | null
  found: Set<string>
  hover: ReturnType<typeof useHoverCard>
  onOpen: () => void
}) {
  const [last, setLast] = useState('') // the card Tab goes to
  const stop = cards.some(c => c.id === last) ? last : cards[0]?.id

  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape' && hover.open) {
      e.preventDefault()
      return hover.close()
    }
    const blocks = [...e.currentTarget.querySelectorAll('button')]
    const at = blocks.findIndex(b => b === document.activeElement)
    const to = {
      ArrowLeft: at - 1,
      ArrowRight: at + 1,
      Home: 0,
      End: blocks.length - 1,
    }[e.key]
    if (to === undefined || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    blocks[to]?.focus()
  }

  return (
    <div
      role="group"
      aria-label={name}
      onKeyDown={onKeyDown}
      className="grid grid-cols-8 gap-1.5"
    >
      {cards.map(card => (
        <CardBlock
          key={card.id}
          card={card}
          outlined={
            picked === null
              ? found.has(card.id)
              : card.programs.some(p => p.owner === picked)
          }
          tabIndex={card.id === stop ? 0 : -1}
          onClick={onOpen}
          onFocus={e => {
            setLast(card.id)
            if (isMovedByKey()) hover.show(card.id, e.currentTarget)
          }}
          onBlur={hover.close}
          {...hover.pointAt(card.id)}
        />
      ))}
    </div>
  )
}

export function CardRows({
  machines,
  cards,
  lastCards,
  picked,
  found,
  onOpen,
  lead,
}: {
  machines: MachineReading[]
  cards: Card[]
  lastCards: Card[] // of the machines that have not answered
  picked: string | null // a person, whose cards are outlined
  found: Set<string> // else those a request for free cards found
  onOpen: (target: MonitorTarget) => void
  lead?: React.ReactNode // instead of the legend
}) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  const { why, since } = useSilence()
  const silent = machines.filter(m => m.state === 'unreachable')
  const isSilent = silent.length === machines.length
  // One reason for all, a missing network most often, is said once.
  const reasons = new Set(silent.map(why))
  const shared = isSilent && reasons.size === 1 ? [...reasons][0] : null
  const rows = machines
    .map(m => ({
      ...m,
      id: targetId(m.target),
      cards: (m.answered ? cards : lastCards).filter(
        c => targetId(c.target) === targetId(m.target)
      ),
    }))
    .filter(row => row.cards.length > 0 || !row.answered)
  const hover = useHoverCard()
  // Gone from the reading: then nothing shows.
  const at = rows.find(row => row.cards.some(c => c.id === hover.open?.id))
  const open = at?.cards.find(c => c.id === hover.open?.id)
  if (rows.length === 0 && !lead) return null

  return (
    <Tile>
      <div className="mb-1 flex items-center gap-4">
        {lead ? (
          <div className="flex-1">{lead}</div>
        ) : isSilent ? (
          <div className="flex-1">
            <h2 className="type-section">{t('monitor.noAnswer')}</h2>
            {shared && <p className="text-sm">{shared}</p>}
          </div>
        ) : (
          <div className="flex flex-1 flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--m-muted)]">
            {STATES.map(state => (
              <span key={state} className="flex items-center gap-1.5">
                <span
                  className={cn('size-2.5 rounded-[3px] border', LOOK[state])}
                />
                {t(`monitor.jobs.state.${state}`)}
              </span>
            ))}
          </div>
        )}
        {!lead && silent.length > 0 && (
          <div className="-my-1.5">
            <TryAgain machines={silent.map(m => m.target)} />
          </div>
        )}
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
            {!row.answered && !isSilent && (
              <span className="block text-xs text-[var(--m-muted)]">
                {t(`monitor.status.${row.state}`)}
              </span>
            )}
          </button>
          <div>
            {!row.answered && (
              <p className="py-1 text-xs text-[var(--m-muted)]">
                {together(!shared && why(row), since(row))}
              </p>
            )}
            <div className={cn(!row.answered && 'grayscale')}>
              <MachineCards
                name={label(row.target)}
                cards={row.cards}
                picked={picked}
                found={found}
                hover={hover}
                onOpen={() => onOpen(row.target)}
              />
            </div>
          </div>
        </div>
      ))}
      {hover.open && at && open && (
        <HoverCard
          anchor={hover.open.anchor}
          {...hover.onCard}
          className="w-72"
        >
          <GpuCard
            key={open.id}
            card={open}
            lastAt={at.answered ? null : (at.last?.atMs ?? null)}
          />
        </HoverCard>
      )}
    </Tile>
  )
}
