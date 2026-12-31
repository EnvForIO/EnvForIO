/**
 * One machine on the overview, the coarse result: name, kind, status, a
 * block per GPU coloured by its use (heatmap scale) with the number under
 * it, then CPU, memory and the hottest GPU; what is wrong when something is.
 * A machine that cannot be read is greyed out with why, and when it was last
 * seen. Pointing at a block says more
 * about that GPU. Click to open its detail;
 * right-click for a menu (drawn by the app, not the OS's) to open it or take it off the overview.
 */
import { Trans, useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { useMachineInfo, useMyNames, useRemoveMachine } from '@/api/monitor'
import { ExternalLinkIcon, Trash2Icon } from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { HoverCard, useHoverCard } from '@/components/ui/hover-card'
import { cn } from '@/lib/utils'
import {
  figureColor,
  heat,
  loadFill,
  percent,
  share,
  tempColor,
} from '../format'
import {
  gpuSummary,
  hottest,
  isMemoryFull,
  statusColor,
  troubles,
} from '../machine'
import { GpuCard } from '../GpuCard'
import { Meter } from '../parts'
import { readCards } from '../jobs/facts'
import type { MachineReading } from '../readings'
import { troubleText, useSilence } from '../silence-text'
import { useMachineLabel } from '../useMachineLabel'

function Figure({
  label,
  value,
  color,
}: {
  label: string
  value: string
  color?: string
}) {
  return (
    <span className="text-[var(--m-muted)]">
      {label}{' '}
      <b
        className="font-medium tabular-nums"
        style={color ? { color } : undefined}
      >
        {value}
      </b>
    </span>
  )
}

export function MachineTile({
  reading,
  onOpen,
}: {
  reading: MachineReading
  onOpen: () => void
}) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  const { target, last: now, state } = reading
  const { why, since } = useSilence()
  const { data: info } = useMachineInfo(target)
  const offline = !reading.answered
  const hot = hottest(now)
  const memory = now ? share(now.memory.used, now.memory.total) : 0
  const gpus = now?.gpus ?? []
  const remove = useRemoveMachine()
  const hover = useHoverCard()
  const { data: myNames = [] } = useMyNames()
  const pointedAt =
    hover.open &&
    readCards([{ target, history: reading.samples }], myNames).find(
      card => String(card.gpu.index) === hover.open?.id
    )

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <button
            type="button"
            onClick={onOpen}
            className={cn(
              'monitor-tile flex min-h-44 min-w-0 flex-col gap-2 rounded-xl bg-[var(--m-tile)] px-(--page-pad) py-4 text-start hover:bg-[image:linear-gradient(var(--accent),var(--accent))]'
            )}
          >
            <div className="flex items-baseline gap-2">
              <span className="truncate text-base font-medium">
                {label(target)}
              </span>
              <span className="text-2xs text-[var(--m-muted)]">
                {target.kind === 'local'
                  ? t('monitor.kind.local')
                  : target.kind.toUpperCase()}
              </span>
              <span
                className="ms-auto flex shrink-0 items-center gap-1.5 text-2xs"
                style={{
                  color: statusColor(state),
                }}
              >
                <span
                  className="size-[7px] rounded-full"
                  style={{ background: statusColor(state) }}
                />
                {t(`monitor.status.${state}`)}
              </span>
            </div>
            <p className="flex gap-3 text-2xs text-[var(--m-muted)]">
              <span className="min-w-0 flex-1 truncate">
                {gpus.length > 0 ? gpuSummary(gpus) : (info?.cpuBrand ?? '')}
              </span>
              {!offline && now && state === 'attention' && (
                <span className="max-w-3/5 shrink-0 truncate text-[var(--level-bad)] first-letter:uppercase">
                  {troubleText(troubles(now), t)}
                </span>
              )}
            </p>
            {gpus.length > 0 ? (
              <div
                // The last reading, without colour: it may not hold any more.
                className={cn(
                  'grid min-h-12 flex-1 gap-1',
                  offline && 'grayscale'
                )}
                style={{
                  gridTemplateColumns: `repeat(${Math.min(8, gpus.length)}, minmax(0, 1fr))`,
                }}
              >
                {gpus.map(g => (
                  <div
                    key={g.index}
                    {...hover.pointAt(String(g.index))}
                    className="flex min-h-0 flex-col gap-1"
                  >
                    <div
                      className="heat flex-1 rounded-sm transition-colors duration-200"
                      style={{
                        background: offline
                          ? 'var(--m-track)'
                          : heat(g.usage ?? 0),
                      }}
                    />
                    <span
                      className="text-center text-2xs tabular-nums"
                      style={{
                        color: offline ? 'var(--m-muted)' : undefined,
                      }}
                    >
                      {offline || g.usage === null ? '–' : Math.round(g.usage)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-1 flex-col justify-center">
                {now && !offline && (
                  <>
                    <span className="text-3xl font-medium tabular-nums">
                      {percent(now.cpu.usage)}
                    </span>
                    <span className="mb-1.5 text-2xs text-[var(--m-muted)]">
                      {t('monitor.cpu')}
                    </span>
                    <Meter
                      value={now.cpu.usage}
                      color={loadFill(now.cpu.usage)}
                    />
                  </>
                )}
              </div>
            )}
            <div className="flex gap-3 text-2xs">
              {offline ? (
                <span className="flex flex-col text-[var(--m-muted)]">
                  <span>{why(reading)}</span>
                  <span>{since(reading)}</span>
                </span>
              ) : (
                <>
                  <Figure
                    label={t('monitor.cpu')}
                    value={percent(now?.cpu.usage ?? 0)}
                    color={figureColor(false)}
                  />
                  <Figure
                    label={t('monitor.mem')}
                    value={percent(memory)}
                    color={figureColor(!!now && isMemoryFull(now))}
                  />
                  {hot !== null && (
                    <span className="ms-auto text-[var(--m-muted)]">
                      <Trans
                        i18nKey="monitor.hottest"
                        values={{ temperature: `${hot}°C` }}
                        components={{
                          value: (
                            <b
                              className="font-medium tabular-nums"
                              style={{ color: tempColor(hot) }}
                            />
                          ),
                        }}
                      />
                    </span>
                  )}
                </>
              )}
            </div>
          </button>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem onSelect={onOpen}>
            <ExternalLinkIcon />
            {t('monitor.openDetail')}
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem
            variant="destructive"
            onSelect={() =>
              remove.mutate(target, { onError: e => toast.error(errorText(e)) })
            }
          >
            <Trash2Icon />
            {t('monitor.remove')}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      {hover.open && pointedAt && (
        <HoverCard
          anchor={hover.open.anchor}
          {...hover.onCard}
          className="w-72"
        >
          <GpuCard
            key={hover.open.id}
            card={pointedAt}
            lastAt={offline ? (now?.atMs ?? null) : null}
          />
        </HoverCard>
      )}
    </>
  )
}
