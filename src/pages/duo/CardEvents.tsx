/**
 * The day's events of the shown calendars over the tasks of the Mini mode
 * card; what is over folds into one word. A click opens the day in the main window's calendar.
 */
import { useTranslation } from 'react-i18next'
import { useDayEvents } from '@/hooks/use-day-events'
import { commands } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { spanLabel, startLabel } from '@/pages/calendar/events'

export function CardEvents({
  day,
  isEmpty,
}: {
  day: string
  isEmpty: boolean // no tasks either: then say so
}) {
  const { t } = useTranslation()
  const { over, next, ...rest } = useDayEvents(day)
  if (rest.isEmpty)
    return (
      isEmpty && (
        <p className="px-2 py-6 text-center text-sm text-muted-foreground">
          {t('duo.empty')}
        </p>
      )
    )
  const hasMore = rest.overCount + rest.moreCount > 0
  return (
    <>
      {[...over, ...next].map((event, i) => (
        <button
          key={event.id}
          type="button"
          {...tip(
            [event.title, spanLabel(event), event.location]
              .filter(Boolean)
              .join('\n')
          )}
          onClick={() => void commands.openCalendarDay(day)}
          className={cn(
            'flex w-full items-center gap-2 rounded-lg px-2 py-1 text-start text-xs hover:bg-accent',
            i < over.length && 'text-muted-foreground'
          )}
        >
          <span className="grid size-4 shrink-0 place-items-center">
            <span
              className="size-2 rounded-full"
              style={{ background: event.color }}
            />
          </span>
          <span className="min-w-0 flex-1 truncate">{event.title}</span>
          <span className="shrink-0 text-muted-foreground tabular-nums">
            {startLabel(event, day) || t('events.allDay')}
          </span>
        </button>
      ))}
      {hasMore && (
        <div className="flex gap-3 py-1 ps-8 text-xs text-primary">
          {rest.overCount > 0 && (
            <button
              type="button"
              onClick={rest.showOver}
              className="rounded-sm hover:underline"
            >
              {t('events.over', { count: rest.overCount })}
            </button>
          )}
          {rest.moreCount > 0 && (
            <button
              type="button"
              onClick={rest.showAll}
              className="rounded-sm hover:underline"
            >
              {t('events.more', { count: rest.moreCount })}
            </button>
          )}
        </div>
      )}
    </>
  )
}
