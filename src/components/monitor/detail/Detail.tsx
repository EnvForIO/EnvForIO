/**
 * One machine in detail: back to the overview, its name, GPUs and status;
 * a tile per GPU with the programs on it; the GPU heatmap beside CPU and
 * storage. A machine that
 * cannot be read says why, and dims its last reading. It can be taken off
 * the overview from here.
 */
import { BarCrumbs } from '@/components/layout/BarCrumbs'
import { useTranslation } from 'react-i18next'
import { AlertTriangleIcon } from 'lucide-react'
import { useMachineInfo, useRemoveMachine } from '@/api/monitor'
import { CopyButton } from '@/components/CopyButton'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { MonitorTarget } from '@/lib/tauri-bindings'
import { useMonitorStore } from '@/store/monitor-store'
import { gpuSummary, targetId, troubles } from '../machine'
import { fullMoment, inText, moment } from '@/lib/day-label'
import { StatusPill, Tile } from '../parts'
import { useReadings } from '../readings'
import { whySilent } from '../silence'
import { troubleText } from '../silence-text'
import { TryAgain } from '../TryAgain'
import { useMachineLabel } from '../useMachineLabel'
import { GpuTile } from './GpuTile'
import { Heatmap } from './Heatmap'
import { CpuTile, StorageTile } from './SystemTiles'
import { tip } from '@/lib/tip'
import { inRow } from '@/i18n/words'

const NO_HISTORY: never[] = []

/** GPUs in even rows of at most four (8 cards read 4 + 4, never 3 + 3 + 2). */
const GPU_COLUMNS: Record<number, string> = {
  1: 'grid-cols-1 md:grid-cols-2',
  2: 'grid-cols-1 md:grid-cols-2',
  3: 'grid-cols-1 md:grid-cols-3',
  4: 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4',
  5: 'grid-cols-1 md:grid-cols-3',
  6: 'grid-cols-1 md:grid-cols-3',
}

export function Detail({
  target,
  onBack,
}: {
  target: MonitorTarget
  onBack: () => void
}) {
  const { t } = useTranslation()
  const label = useMachineLabel()
  const id = targetId(target)
  const history = useMonitorStore(state => state.history[id] ?? NO_HISTORY)
  const error = useMonitorStore(state => state.errors[id])
  const { data: info } = useMachineInfo(target)
  const remove = useRemoveMachine()
  const now = history.at(-1)
  const [reading] = useReadings([target])
  const isOld = !reading?.answered
  const why = whySilent(error, target, t)
  const spec = inRow(
    now && now.gpus.length > 0 ? gpuSummary(now.gpus) : null,
    info?.cpuBrand,
    info?.os
  )

  return (
    <div className="flex flex-col gap-2">
      <BarCrumbs
        above={t('monitor.title')}
        here={label(target)}
        onUp={onBack}
      />
      <header className="page-head flex-wrap gap-x-3">
        <div className="page-title">
          <div className="group/name flex min-w-0 items-center gap-2">
            <h1 className="truncate type-page">{label(target)}</h1>
            {target.kind === 'ssh' && (
              <CopyButton
                value={target.host}
                label={t('copy.host')}
                className="opacity-0 group-hover/name:opacity-100 focus-visible:opacity-100"
              />
            )}
          </div>
          <p className="truncate text-ui text-[var(--m-muted)]">{spec}</p>
        </div>
        <div className="ms-auto flex items-center gap-2">
          <StatusPill
            status={reading?.state ?? 'connecting'}
            text={
              now && reading?.state === 'attention'
                ? t('monitor.attention', {
                    what: troubleText(troubles(now), t),
                  })
                : undefined
            }
          />
          <Button
            size="sm"
            variant="ghost"
            onClick={() => remove.mutate(target, { onSuccess: onBack })}
          >
            {t('monitor.remove')}
          </Button>
        </div>
      </header>

      {error && (
        <Tile className="flex items-start gap-2.5 text-sm">
          <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-destructive" />
          <div className="flex flex-col gap-0.5">
            <span>{t('monitor.unreachable')}</span>
            {why !== error && <span>{why}</span>}
            <code className="text-xs break-all text-muted-foreground">
              {error}
            </code>
          </div>
          <span className="ms-auto flex shrink-0 items-center gap-2">
            <TryAgain machines={[target]} />
            <CopyButton value={error} label={t('copy.error')} />
          </span>
        </Tile>
      )}

      {!now ? (
        !error && (
          <p className="px-(--page-pad) text-sm text-[var(--m-muted)]">
            {t('monitor.waiting')}
          </p>
        )
      ) : (
        <div
          className={cn(
            'flex flex-col gap-2',
            isOld && '[--m-tile:transparent] grayscale'
          )}
        >
          {isOld && (
            <p
              {...tip(fullMoment(now.atMs))}
              className="self-start px-(--page-pad) text-sm"
            >
              {t('monitor.lastReading', { at: inText(moment(now.atMs)) })}
            </p>
          )}
          {now.gpus.length > 0 && (
            <div
              className={cn(
                'grid gap-2',
                GPU_COLUMNS[now.gpus.length] ?? GPU_COLUMNS[4]
              )}
            >
              {now.gpus.map(g => (
                <GpuTile key={g.index} gpu={g} history={history} />
              ))}
            </div>
          )}
          <div className="grid grid-cols-1 gap-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Heatmap history={history} />
            <div className="flex flex-col gap-2">
              <CpuTile now={now} info={info} />
              <StorageTile now={now} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
