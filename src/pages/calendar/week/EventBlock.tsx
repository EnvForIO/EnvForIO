/** An event among the hours of the week; read-only, a click opens its card. */
import type { CalendarEvent } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { EventPopover } from '../event/EventPopover'
import { placeLabel, spanLabel, startLabel } from '../events'
import { BLOCK } from './block'
import { BlockText } from './BlockText'

export function EventBlock({
  event,
  date,
  style,
}: {
  event: CalendarEvent
  date: string
  style: React.CSSProperties & { height: number }
}) {
  const { title, location, color } = event
  return (
    <EventPopover event={event}>
      <button
        type="button"
        {...tip([title, spanLabel(event), location].filter(Boolean).join('\n'))}
        onDoubleClick={e => e.stopPropagation()}
        className={BLOCK}
        style={{
          ...style,
          background: `color-mix(in oklab, ${color} 16%, var(--background))`,
          borderInlineStart: `3px solid ${color}`,
        }}
      >
        <BlockText
          title={title}
          more={[startLabel(event, date), placeLabel(location)]
            .filter(Boolean)
            .join(' ')}
          height={style.height}
        />
      </button>
    </EventPopover>
  )
}
