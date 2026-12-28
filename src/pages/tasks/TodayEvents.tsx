/**
 * Today's events of the shown calendars, over the tasks of My Day: the time,
 * the title and the place. What is over is one short word at the end of the
 * first line (`useDayEvents`). A click opens the event's card.
 */
import { useTranslation } from 'react-i18next'
import { useDayEvents } from '@/hooks/use-day-events'
import type { CalendarEvent } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { EventPopover } from '@/pages/calendar/event/EventPopover'
import { placeLabel, spanLabel } from '@/pages/calendar/events'

const LINK =
  'shrink-0 self-center rounded-sm text-xs text-primary hover:underline'

export function TodayEvents({ today }: { today: string }) {
  const { t } = useTranslation()
  const { over, next, isEmpty, ...rest } = useDayEvents(today)
  if (isEmpty) return null

  const more = [
    rest.overCount > 0 && (
      <button key="over" type="button" onClick={rest.showOver} className={LINK}>
        {t(next.length === 0 ? 'events.allOver' : 'events.over', {
          count: rest.overCount,
        })}
      </button>
    ),
    rest.moreCount > 0 && (
      <button key="more" type="button" onClick={rest.showAll} className={LINK}>
        {t('events.more', { count: rest.moreCount })}
      </button>
    ),
  ]
  const shown = [...over, ...next]
  return (
    <section aria-label={t('events.today')} className="my-1 flex flex-col">
      {shown.map((event, i) => (
        <div key={event.id} className="flex gap-3">
          <Row event={event} isOver={i < over.length} />
          {i === 0 && more}
        </div>
      ))}
      {shown.length === 0 && (
        <div className="flex h-7 gap-3 text-xs">{more}</div>
      )}
    </section>
  )
}

function Row({ event, isOver }: { event: CalendarEvent; isOver: boolean }) {
  const { t } = useTranslation()
  return (
    <EventPopover event={event} side="bottom">
      <button
        type="button"
        className={cn(
          '-mx-2 flex h-7 min-w-0 flex-1 items-center gap-3 rounded-md px-2 text-start text-ui hover:bg-accent',
          isOver && 'text-muted-foreground'
        )}
      >
        <span
          className="h-4 w-[3px] shrink-0 rounded-full"
          style={{ background: event.color }}
        />
        <span className="w-24 shrink-0 text-xs text-muted-foreground tabular-nums">
          {spanLabel(event) || t('events.allDay')}
        </span>
        <span className="min-w-0 truncate">{event.title}</span>
        <span className="ms-auto max-w-2/5 shrink-0 truncate text-xs text-muted-foreground">
          {placeLabel(event.location)}
        </span>
      </button>
    </EventPopover>
  )
}
