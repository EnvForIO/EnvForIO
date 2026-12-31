/**
 * The programs on one GPU, at the foot of its tile, heaviest first: whose
 * each is, VRAM and (when the machine tells it) how long it has run. The
 * user's own say their script, as on Runs; no command line is shown. The
 * process ID is in the tip, and a click copies it.
 *
 * A program with no user is one no source on the machine names: /proc
 * hidden with hidepid and no gpustat cache from root, or a container.
 */
import { useTranslation } from 'react-i18next'
import { useMyNames } from '@/api/monitor'
import { CopyButton } from '@/components/CopyButton'
import type { GpuProcess } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { bytes, duration } from '../format'
import { ME, UNKNOWN, ownerOf } from '../jobs/facts'
import { named } from '@/i18n/words'

export function GpuPrograms({ processes }: { processes: GpuProcess[] }) {
  const { t } = useTranslation()
  const { data: myNames = [] } = useMyNames()
  if (processes.length === 0) return null
  const sorted = [...processes].sort(
    (a, b) => (b.gpuMemory ?? 0) - (a.gpuMemory ?? 0)
  )
  const timed = sorted.some(p => p.runningSecs !== null)

  return (
    <div className="flex flex-col gap-0.5 pt-1 text-2xs tabular-nums">
      {sorted.map(p => {
        const owner = ownerOf(p, myNames)
        const script = owner === ME ? p.name : ''
        return (
          <div key={p.pid} className="flex items-baseline gap-2">
            <CopyButton
              value={String(p.pid)}
              // The name in full, too: a tile is narrow.
              label={
                script || p.user
                  ? named(script || p.user, t('copy.pid'))
                  : t('copy.pid')
              }
              className="min-w-0 grid-cols-[minmax(0,1fr)] justify-items-start *:max-w-full"
            >
              <span className="flex min-w-0 gap-2">
                <span
                  className={cn(
                    script ? 'shrink-0' : 'truncate',
                    owner === UNKNOWN
                      ? 'text-[var(--m-muted)] italic'
                      : 'font-medium'
                  )}
                >
                  {owner === ME
                    ? t('monitor.jobs.you')
                    : owner || t('monitor.otherUser')}
                </span>
                {script && (
                  <span className="truncate text-[var(--m-muted)]">
                    {script}
                  </span>
                )}
              </span>
            </CopyButton>
            <span className="ms-auto shrink-0">
              {p.gpuMemory === null ? '' : bytes(p.gpuMemory)}
            </span>
            {timed && (
              <span className="w-12 shrink-0 text-end text-[var(--m-muted)]">
                {p.runningSecs === null ? '' : duration(p.runningSecs)}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}
