/** Any drawing of an event as a button that opens the event's card. */
import { useState } from 'react'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import type { CalendarEvent } from '@/lib/tauri-bindings'
import { EventCard } from './EventCard'

export function EventPopover({
  event,
  side = 'right',
  children,
}: {
  event: CalendarEvent
  side?: 'right' | 'bottom'
  children: React.ReactElement // a button
}) {
  const [isOpen, setIsOpen] = useState(false)
  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        side={side}
        align="start"
        collisionPadding={12}
        aria-label={event.title}
        className="w-80 p-4"
        // The day under it has a double-click and a menu of its own.
        onDoubleClick={e => e.stopPropagation()}
        onContextMenu={e => e.stopPropagation()}
      >
        <EventCard event={event} onDone={() => setIsOpen(false)} />
      </PopoverContent>
    </Popover>
  )
}
