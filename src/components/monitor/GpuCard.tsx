/**
 * More about one GPU, in the hover card of the Jobs view and the overview:
 * its use, memory, temperature and power, and who runs what on it. It changes
 * in place with every reading; the programs keep their order until one starts
 * or ends. The name of a program shows only for the user's own.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { bytes, duration, percent } from './format'
import { inText, moment } from '@/lib/day-label'
import { ME, type Card } from './jobs/facts'
import { gpuTitle } from './machine'

const MOST = 6 // programs listed; the rest are counted

/** The programs in the order they had before, while they are the same ones. */
function useSteadyOrder(programs: Card['programs']): Card['programs'] {
  const pids = programs.map(p => p.process.pid)
  const [order, setOrder] = useState(pids)
  const isSame =
    pids.length === order.length && pids.every(pid => order.includes(pid))
  if (!isSame) {
    setOrder(pids)
    return programs
  }
  return [...programs].sort(
    (a, b) => order.indexOf(a.process.pid) - order.indexOf(b.process.pid)
  )
}

export function GpuCard({
  card,
  lastAt,
}: {
  card: Card
  lastAt: number | null // ms, when this is an old reading
}) {
  const { t } = useTranslation()
  const { gpu, state, target } = card
  const programs = useSteadyOrder(card.programs)
  const figures = [
    gpu.usage !== null &&
      t('monitor.jobs.use', { percent: percent(gpu.usage) }),
    gpu.memoryUsed !== null &&
      (gpu.memoryTotal === null
        ? bytes(gpu.memoryUsed)
        : t('monitor.jobs.memoryOf', {
            used: bytes(gpu.memoryUsed),
            total: bytes(gpu.memoryTotal),
          })),
    gpu.temperature !== null && `${gpu.temperature}°C`,
    typeof gpu.powerWatts === 'number' &&
      (gpu.powerLimitWatts
        ? t('monitor.jobs.wattsOf', {
            used: Math.round(gpu.powerWatts),
            limit: Math.round(gpu.powerLimitWatts),
          })
        : `${Math.round(gpu.powerWatts)} W`),
  ].filter(text => text !== false)

  return (
    <div data-gpu-card className="flex flex-col gap-2 text-xs tabular-nums">
      {lastAt !== null && (
        <p className="text-muted-foreground">
          {t('monitor.lastReading', { at: inText(moment(lastAt)) })}
        </p>
      )}
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-ui font-medium">{gpuTitle(gpu)}</span>
          <span className="text-end text-muted-foreground">
            {t(`monitor.jobs.state.${state}`)}
          </span>
        </div>
        {figures.length > 0 && (
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {figures.map((text, i) => (
              <span key={i}>{text}</span>
            ))}
          </div>
        )}
        {target.kind === 'local' ? (
          <p className="text-muted-foreground">{t('monitor.jobs.untold')}</p>
        ) : (
          programs.length > 0 && (
            <ul className="flex flex-col gap-1 pt-1">
              {programs.slice(0, MOST).map(({ process, owner }) => (
                <li key={process.pid} className="flex items-baseline gap-2">
                  <span className="shrink-0 font-medium">
                    {owner === ME
                      ? t('monitor.jobs.you')
                      : owner || t('monitor.otherUser')}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">
                    {[owner === ME && process.name, `PID ${process.pid}`]
                      .filter(Boolean)
                      .join(', ')}
                  </span>
                  {process.gpuMemory !== null && (
                    <span className="shrink-0">{bytes(process.gpuMemory)}</span>
                  )}
                  {process.runningSecs !== null && (
                    <span className="w-12 shrink-0 text-end text-muted-foreground">
                      {duration(process.runningSecs)}
                    </span>
                  )}
                </li>
              ))}
              {programs.length > MOST && (
                <li className="text-muted-foreground">
                  {t('monitor.jobs.andMore', { count: programs.length - MOST })}
                </li>
              )}
            </ul>
          )
        )}
      </div>
    </div>
  )
}
