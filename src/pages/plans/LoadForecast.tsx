/**
 * The next 14 days as bars: planned project work per day, and a line at the
 * day's available time. The value stands over whichever is higher. Only what
 * is over the day's time, or over 24 hours when no time is set, is red.
 */
import { useTranslation } from 'react-i18next'
import { useLoadForecast } from '@/api/plans'
import { formatMinutes } from '@/lib/duration'
import { cn } from '@/lib/utils'
import { fullDate, parseDate } from '@/pages/tasks/dates'
import { DAY_MINUTES, shortMinutes } from './limit'
import { tip } from '@/lib/tip'

const HEIGHT = 64 // px for the tallest bar or capacity
const LABEL = 18 // px above a bar for its value
const FOOT = 18 // px under a bar for its day

export function LoadForecast() {
  const { t } = useTranslation()
  const { data: days = [] } = useLoadForecast()
  const top = Math.max(
    1,
    ...days.map(d => Math.max(d.minutes, d.capacity ?? 0))
  )
  const px = (minutes: number) => Math.round((minutes / top) * HEIGHT)

  return (
    <div
      className="flex items-end gap-1"
      style={{ height: HEIGHT + LABEL + FOOT }}
    >
      {days.map(day => {
        const time = day.capacity ?? DAY_MINUTES
        const over = day.minutes > time
        const height = Math.max(day.minutes > 0 ? 2 : 0, px(day.minutes))
        const date = parseDate(day.date)
        return (
          <div
            key={day.date}
            className="relative flex flex-1 flex-col items-center justify-end"
            {...tip(
              t(
                day.meetings > 0
                  ? 'plans.forecastMeetings'
                  : 'plans.forecastTooltip',
                {
                  date: fullDate(day.date),
                  minutes: formatMinutes(day.minutes),
                  capacity:
                    day.capacity === null
                      ? t('plans.noLimit')
                      : formatMinutes(day.capacity),
                  meetings: formatMinutes(day.meetings),
                }
              )
            )}
          >
            {day.capacity !== null && (
              <div
                className="absolute inset-x-0 h-px bg-foreground/40"
                style={{ bottom: px(day.capacity) + FOOT }}
              />
            )}
            {day.minutes > 0 && (
              <span
                className={cn(
                  'absolute text-2xs leading-4 tabular-nums',
                  over ? 'font-medium text-destructive' : 'text-foreground/70'
                )}
                style={{
                  bottom: Math.max(height, px(day.capacity ?? 0)) + FOOT + 1,
                }}
              >
                {shortMinutes(day.minutes)}
              </span>
            )}
            <div
              className="flex w-full flex-col overflow-hidden rounded-sm bg-primary/70"
              style={{ height }}
            >
              {over && (
                <div
                  className="bg-destructive"
                  style={{ height: height - px(time) }}
                />
              )}
            </div>
            <span className="mt-0.5 text-2xs leading-4 text-muted-foreground tabular-nums">
              {date.getDate()}
            </span>
          </div>
        )
      })}
    </div>
  )
}
