/** What colour, size, lines and rings mean, in a line of its own below. */
import { useTranslation } from 'react-i18next'
import type { LibraryMap } from '@/lib/tauri-bindings'
import { yearsOf } from './model'
import { OwnMark } from './OwnMark'
import { YEAR_RAMP } from './shade'

/** `strength` as on the map, which draws them stronger on more contrast. */
const Line = ({ strength }: { strength: string }) => (
  <span className="h-px w-5 bg-foreground" style={{ opacity: strength }} />
)

export function MapLegend({ map, end }: { map: LibraryMap; end: number }) {
  const { t } = useTranslation()
  const years = yearsOf(map.papers)
  const has = (cites: boolean) => map.links.some(l => l.cites === cites)
  return (
    <div
      style={{ paddingInlineEnd: end + 20 }}
      className="flex min-h-10 shrink-0 ps-5 pt-1.5 pb-3 flex-wrap items-center gap-x-4 gap-y-1 text-2xs text-muted-foreground [&>span]:flex [&>span]:items-center [&>span]:gap-1.5"
    >
      {years && years.from !== years.to && (
        <span className="tabular-nums">
          {years.from}
          <span
            className="h-1.5 w-14 rounded-full"
            style={{ background: YEAR_RAMP }}
          />
          {years.to}
        </span>
      )}
      {has(true) && (
        <span>
          <Line strength="max(0.6, var(--map-lines))" />
          {t('paperMap.legend.cites')}
        </span>
      )}
      {has(false) && (
        <span>
          <Line strength="max(0.2, var(--map-lines) * 0.5)" />
          {t('paperMap.legend.alike')}
        </span>
      )}
      {map.papers.some(p => p.citedHere > 0) && (
        <span>{t('paperMap.legend.size')}</span>
      )}
      {map.papers.some(p => p.hasNotes) && (
        <span>
          <OwnMark />
          {t('paperMap.withNotes')}
        </span>
      )}
    </div>
  )
}
