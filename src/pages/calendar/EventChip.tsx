/**
 * An event of a calendar on a day: a bar in the calendar's colour, the start
 * time on its first day, the title, on two lines where the day has room. Read-only; a click opens its card.
 */
import type { CalendarEvent } from '@/lib/tauri-bindings'
import { spanLabel, startLabel } from './events'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { EventPopover } from './event/EventPopover'

export function EventChip({
  event: e,
  date,
  isRoomy = false,
}: {
  event: CalendarEvent
  date: string
  isRoomy?: boolean // two lines, as a task
}) {
  const start = startLabel(e, date)
  const said = [e.title, spanLabel(e), e.location].filter(Boolean).join('\n')
  return (
    <EventPopover event={e}>
      <button
        type="button"
        {...tip(said)}
        onDoubleClick={event => event.stopPropagation()}
        className={cn(
          'w-full min-w-0 shrink-0 rounded-sm px-1.5 text-start text-2xs hover:brightness-95 dark:hover:brightness-115',
          isRoomy ? 'min-h-5.5 py-[3px]' : 'h-5.5'
        )}
        style={{
          background: e.allDay
            ? `color-mix(in oklab, ${e.color} 15%, transparent)`
            : undefined,
          borderInlineStart: `3px solid ${e.color}`,
        }}
      >
        <span
          className={cn(
            'block',
            isRoomy ? 'line-clamp-2 break-words' : 'truncate'
          )}
        >
          {start && (
            <span className="text-muted-foreground tabular-nums">{start} </span>
          )}
          {e.title}
        </span>
      </button>
    </EventPopover>
  )
}
