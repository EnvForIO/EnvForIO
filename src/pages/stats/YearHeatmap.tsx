/**
 * The completion heatmap of the last 53 weeks, sized to the page: one
 * square per day in a grid that fills the width, month names above,
 * Mon / Wed / Fri at the left and a less-to-more key below. Darker squares
 * mean more of that day's tasks were done.
 */
import { useTranslation } from 'react-i18next'
import { useDayCompletion } from '@/api/tasks'
import { monthName, weekdayName } from '@/lib/day-label'
import { cn } from '@/lib/utils'
import { heatmapGrid } from '@/pages/duo/heatmap-range'
import { fullDate, parseDate } from '@/pages/tasks/dates'
import { completionLevel, monthStarts } from './chart-layout'
import { tip } from '@/lib/tip'

/** The app's ink at each `completionLevel`; 0 = has tasks, none done. On a
 *  dark ground the same steps start higher, or they sink into it. */
const LEVELS = [
  'bg-primary/15 dark:bg-primary/35',
  'bg-primary/40 dark:bg-primary/55',
  'bg-primary/70 dark:bg-primary/80',
  'bg-primary',
] as const
const NO_TASKS = 'bg-foreground/[0.06] dark:bg-foreground/10'

const DAY_LABELS: Record<number, string> = { 0: 'mon', 2: 'wed', 4: 'fri' }

export function YearHeatmap({ today }: { today: string }) {
  const { t } = useTranslation()
  const grid = heatmapGrid('year', today)
  const { data = [] } = useDayCompletion(grid.from, grid.to)
  const byDate = new Map(data.map(day => [day.date, day]))

  const months = monthStarts(grid.weeks).map(s => ({
    column: s.column,
    name: monthName(parseDate(s.first), 'short'),
  }))

  return (
    <div className="flex flex-col gap-2">
      <div
        className="grid gap-[3px]"
        style={{
          gridTemplateColumns: `2.25rem repeat(${grid.weeks.length}, minmax(0, 1fr))`,
        }}
      >
        {months.map(m => (
          <span
            key={m.column}
            className="text-2xs leading-4 whitespace-nowrap text-muted-foreground"
            style={{ gridRow: 1, gridColumn: `${m.column + 2} / span 3` }}
          >
            {m.name}
          </span>
        ))}
        {Object.entries(DAY_LABELS).map(([row, key]) => (
          <span
            key={key}
            className="self-center text-2xs leading-none text-muted-foreground"
            style={{ gridRow: Number(row) + 2, gridColumn: 1 }}
          >
            {weekdayName(key)}
          </span>
        ))}
        {grid.weeks.flatMap((week, column) =>
          week.map((date, row) => {
            if (date === null || date > today) return null // to come
            const day = byDate.get(date)
            return (
              <div
                key={date}
                {...tip(
                  day
                    ? t('duo.dayTooltip', {
                        date: fullDate(date),
                        done: day.done,
                        total: day.total,
                      })
                    : fullDate(date)
                )}
                style={{ gridRow: row + 2, gridColumn: column + 2 }}
                className={cn(
                  'heat aspect-square w-full rounded-[3px]',
                  day ? LEVELS[completionLevel(day.done, day.total)] : NO_TASKS,
                  date === today && 'ring-1 ring-foreground/50'
                )}
              />
            )
          })
        )}
      </div>
      <div className="flex items-center justify-end gap-1 text-2xs text-muted-foreground">
        <span className="me-1">{t('stats.less')}</span>
        <span className={cn('heat size-2.5 rounded-xs', NO_TASKS)} />
        {LEVELS.map(l => (
          <span key={l} className={cn('heat size-2.5 rounded-xs', l)} />
        ))}
        <span className="ms-1">{t('stats.more')}</span>
      </div>
    </div>
  )
}
