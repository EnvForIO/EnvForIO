/**
 * The form of "Tell me when GPUs are free": how many, how much memory, on
 * which servers. It starts with the last wish. What is true already is said
 * while the user is still choosing; then there is nothing to wait for.
 */
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAskForCards } from '@/api/card-request'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import type { CardWish, MonitorTarget } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { targetId } from '../machine'
import type { MachineReading } from '../readings'
import { useMachineLabel } from '../useMachineLabel'
import type { Card } from './facts'
import { freeAlready, isBeyond, lastWish, numbers, serversOf } from './wish'

const MOST_CARDS = 64
const MOST_MEMORY = 1024 // GB

/** A whole number in reach, else null. */
function whole(text: string, most: number): number | null {
  const n = Number(text)
  return Number.isInteger(n) && n >= 1 && n <= most ? n : null
}

function NumberField({
  label,
  ...props
}: React.ComponentProps<typeof Input> & { label: string }) {
  const id = useId()
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      <Input id={id} type="number" min={1} {...props} />
    </div>
  )
}

interface Shown {
  readings: MachineReading[]
  cards: Card[]
}

function Form({
  readings,
  cards,
  wish: start,
  onDone,
}: Shown & { wish: CardWish | null; onDone: () => void }) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  const ask = useAskForCards()
  const machines = readings.map(r => r.target)
  const servers = readings.filter(r => r.target.kind === 'ssh')
  const [isFirst] = useState(() => lastWish() === null)
  const [count, setCount] = useState(String(start?.count ?? 1))
  const [memory, setMemory] = useState(String(start?.memoryGb ?? ''))
  const [chosen, setChosen] = useState<MonitorTarget[]>(() =>
    // Those of an old wish may be gone.
    start && start.servers.length > 0 ? serversOf(start, machines) : []
  )

  const number = whole(count, MOST_CARDS)
  const memoryGb = memory.trim() === '' ? null : whole(memory, MOST_MEMORY)
  const isReadable =
    number !== null && (memory.trim() === '' || memoryGb !== null)
  const wish: CardWish = { count: number ?? 1, memoryGb, servers: chosen }
  const already = isReadable ? freeAlready(wish, machines, cards) : null
  const isOn = (server: MonitorTarget) =>
    chosen.some(c => targetId(c) === targetId(server))
  const toggle = (server: MonitorTarget, on: boolean) =>
    setChosen(
      on
        ? [...chosen, server]
        : chosen.filter(c => targetId(c) !== targetId(server))
    )

  return (
    <form
      noValidate // what is wrong is said below, in the app's own words
      className="flex flex-col gap-4"
      onSubmit={e => {
        e.preventDefault()
        if (!isReadable) return
        ask.mutate({ wish, already }, { onSuccess: onDone })
      }}
    >
      <div className="flex gap-3">
        <NumberField
          label={t('monitor.ask.count')}
          value={count}
          max={MOST_CARDS}
          aria-invalid={number === null}
          onChange={e => setCount(e.target.value)}
        />
        <NumberField
          label={t('monitor.ask.memory')}
          value={memory}
          max={MOST_MEMORY}
          placeholder={t('monitor.ask.anyMemory')}
          aria-invalid={memory.trim() !== '' && memoryGb === null}
          onChange={e => setMemory(e.target.value)}
        />
      </div>
      {servers.length > 1 && (
        <div role="group" aria-label={t('monitor.ask.servers')}>
          <label className="flex h-7 items-center gap-2 text-ui">
            <Checkbox
              checked={chosen.length === 0}
              onCheckedChange={() => setChosen([])}
            />
            {t('monitor.ask.anyServer')}
          </label>
          <div className="max-h-42 overflow-y-auto">
            {servers.map(({ target, state }) => (
              <label
                key={targetId(target)}
                className="flex h-7 items-center gap-2 text-ui"
              >
                <Checkbox
                  checked={isOn(target)}
                  onCheckedChange={on => toggle(target, on === true)}
                />
                <span className="min-w-0 truncate">{label(target)}</span>
                {state === 'unreachable' && (
                  <span className="ms-auto shrink-0 text-xs text-muted-foreground">
                    {t('monitor.ask.noAnswer')}
                  </span>
                )}
              </label>
            ))}
          </div>
        </div>
      )}
      {/* Its longest text keeps its room: the button stays put meanwhile. */}
      <p
        role="status"
        className={cn(
          'text-xs text-muted-foreground',
          isFirst ? 'min-h-15' : 'min-h-10'
        )}
      >
        {!isReadable
          ? t('monitor.ask.unreadable', {
              cards: MOST_CARDS,
              memory: MOST_MEMORY,
            })
          : already
            ? t('monitor.ask.already', {
                count: already.cards.length,
                gpus: numbers(already.cards),
                machine: label(already.server),
              })
            : isBeyond(wish, readings)
              ? t('monitor.ask.beyond')
              : t('monitor.ask.how')}
        {isFirst && isReadable && !already && ` ${t('monitor.ask.noReserve')}`}
      </p>
      <Button
        type="submit"
        size="sm"
        className="self-end"
        disabled={!isReadable || ask.isPending}
      >
        {already ? t('monitor.ask.show') : t('monitor.ask.submit')}
      </Button>
    </form>
  )
}

/** `children` is the button that opens the form. */
export function AskForCards({
  wish,
  children,
  ...shown
}: Shown & { wish?: CardWish; children: React.ReactNode }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-80"
        aria-label={t('monitor.ask.title')}
      >
        <Form
          {...shown}
          wish={wish ?? lastWish()}
          onDone={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  )
}
