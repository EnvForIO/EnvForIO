/**
 * The GPUs card: how many GPUs are free, a line for each machine with a block
 * per GPU, and the user's own runs. It reads the machines slowly (see
 * `useGlanceFeed`), and says of a reading that is not current when it is from.
 * A click opens the machine in Monitor.
 */
import { useTranslation } from 'react-i18next'
import { useMachines, useGlanceFeed, useMyNames } from '@/api/monitor'
import { known, useReadings } from '@/components/monitor/readings'
import { useTryAgain } from '@/components/monitor/use-try-again'
import { Tips } from '@/components/ui/tips'
import { commands, type MonitorTarget } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { LINK } from '../papers/lines'
import { atAGlance, CURRENT_MS, type AtAGlance } from './at-a-glance'
import { MachineLine } from './MachineLine'
import { MyRuns } from './MyRuns'

const open = (target: MonitorTarget | null) => void commands.openMonitor(target)

export function CardGpus() {
  const { t } = useTranslation()
  useGlanceFeed()
  const { data: machines, isError } = useMachines()
  const { data: myNames = [] } = useMyNames()
  const readings = useReadings(machines ?? [], CURRENT_MS)
  const silent = readings.filter(r => r.state === 'unreachable')
  const { isTrying, again } = useTryAgain(silent.map(r => r.target))
  if (!machines && !isError) return null

  const glance = atAGlance(readings, myNames)
  const sure = known(readings)
  if (glance.lines.length === 0)
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
        <p className="text-balance text-muted-foreground">
          {t(machines?.length ? 'duo.gpus.none' : 'duo.gpus.add')}
        </p>
        <button
          type="button"
          onClick={() => open(null)}
          className="h-8 rounded-md bg-primary px-3 font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {t('duo.gpus.open')}
        </button>
      </div>
    )

  // The user's own come first, however many machines there are; that there are
  // none is the last thing to say, and not said while no machine answers.
  const hasRuns = glance.jobs.length > 0
  const isTold =
    hasRuns ||
    ((sure === 'all' || sure === 'part') &&
      readings.some(r => r.target.kind === 'ssh'))
  const runs = isTold && (
    <MyRuns jobs={glance.jobs} isSure={sure === 'all'} onOpen={open} />
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-2 pb-1.5">
        {sure === 'reading' || sure === 'silent' ? (
          <p className="text-muted-foreground">
            {t(
              sure === 'silent' ? 'monitor.noAnswer' : 'monitor.unknown.reading'
            )}
          </p>
        ) : (
          <Figures glance={glance} />
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        {hasRuns && runs}
        {glance.lines.map(line => (
          <MachineLine
            key={line.id}
            line={line}
            onOpen={() => open(line.target)}
          />
        ))}
        {!hasRuns && runs}
      </div>
      <div className="flex items-baseline gap-3 px-2 pt-2">
        {silent.length > 0 && (
          <button
            type="button"
            disabled={isTrying}
            onClick={again}
            className={cn(LINK, isTrying && 'text-muted-foreground')}
          >
            {t(isTrying ? 'monitor.trying' : 'monitor.tryAgain')}
          </button>
        )}
        <button
          type="button"
          onClick={() => open(null)}
          className={cn(LINK, 'ms-auto')}
        >
          {t('duo.gpus.open')}
        </button>
      </div>
      <Tips />
    </div>
  )
}

function Figures({ glance }: { glance: AtAGlance }) {
  const { t } = useTranslation()
  const { free, busy, mine } = glance
  return (
    <div className="flex flex-wrap items-baseline gap-x-3">
      {(['free', 'busy', 'mine'] as const)
        .filter(one => one !== 'mine' || mine > 0)
        .map(one => (
          <span
            key={one}
            className="text-xs whitespace-nowrap text-muted-foreground"
          >
            <span
              className={cn(
                'text-[1.3125rem]/7 font-semibold tabular-nums',
                one === 'free' && free > 0
                  ? 'text-finished'
                  : one === 'mine'
                    ? 'text-mine'
                    : 'text-foreground'
              )}
            >
              {{ free, busy, mine }[one]}
            </span>{' '}
            {t(`duo.gpus.figure.${one}`)}
          </span>
        ))}
    </div>
  )
}
