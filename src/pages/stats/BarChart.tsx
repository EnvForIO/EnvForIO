/**
 * A small vertical bar chart: one column per item, its value above the bar,
 * the label underneath, more in the tooltip. Every column has a base line, so
 * a quiet period still reads as a chart with nothing in it rather than a blank
 * area; when every value is zero the `empty` line sits over it. A day still to
 * come has only its label: it is not a day on which nothing was done.
 */
import { cn } from '@/lib/utils'
import { labelledColumns } from './chart-layout'
import { tip } from '@/lib/tip'

const VALUE = 16 // px above the tallest bar for its value

interface Bar {
  key: string
  label: string
  value: number | null // null = to come
  shown: string // the value above the bar
  tooltip: string
  highlight?: boolean // e.g. today
}

export function BarChart({
  bars,
  height = 120,
  empty,
}: {
  bars: Bar[]
  height?: number
  empty: string
}) {
  const top = Math.max(1, ...bars.map(b => b.value ?? 0))
  const blank = bars.every(b => !b.value)
  const labelled = labelledColumns(
    bars.length,
    bars.findIndex(b => b.highlight)
  )

  return (
    <div className="relative">
      {/* The values may be wider than their columns, but not widen the page:
          "12时" on each day of a month. */}
      <div
        className={cn(
          'flex contain-inline-size',
          bars.length > 14 ? 'gap-1' : 'gap-2'
        )}
      >
        {bars.map((bar, i) => (
          <div
            key={bar.key}
            {...tip(bar.value === null ? undefined : bar.tooltip)}
            className="flex min-w-0 flex-1 flex-col items-center gap-1.5"
          >
            <div
              className="flex w-full max-w-10 flex-col items-center justify-end"
              style={{ height: height + VALUE }}
            >
              {!!bar.value && (
                <span className="text-2xs leading-4 whitespace-nowrap text-muted-foreground tabular-nums">
                  {bar.shown}
                </span>
              )}
              {bar.value !== null && (
                <div
                  className={cn(
                    'w-full shrink-0 rounded-sm',
                    bar.value === 0
                      ? 'bg-foreground/15'
                      : bar.highlight
                        ? 'bg-primary'
                        : 'bg-primary/70'
                  )}
                  style={{
                    height: Math.max(2, Math.round((bar.value / top) * height)),
                  }}
                />
              )}
            </div>
            <span
              className={cn(
                'h-3.5 text-2xs leading-none whitespace-nowrap tabular-nums',
                bar.highlight
                  ? 'font-medium text-foreground'
                  : 'text-muted-foreground'
              )}
            >
              {labelled[i] ? bar.label : ''}
            </span>
          </div>
        ))}
      </div>
      {blank && (
        <p
          className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-center text-xs text-muted-foreground"
          style={{ height: height + VALUE }}
        >
          {empty}
        </p>
      )}
    </div>
  )
}
