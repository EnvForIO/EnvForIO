/**
 * What an event of a calendar says: when (here, and where it was written
 * when that is another time), where, what about, and whose calendar. It is
 * read-only; from here one joins the meeting or makes a task of it.
 */
import { useTranslation } from 'react-i18next'
import { openUrl } from '@tauri-apps/plugin-opener'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { useEventDetails, usePutEventTasks } from '@/api/calendars'
import { Button } from '@/components/ui/button'
import { useUndoAndTell } from '@/hooks/use-undo-toast'
import { notice } from '@/lib/notice'
import type { CalendarEvent, EventDetails } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import { ownTime, whenLabel } from '../events'
import { eventTask } from './event-task'
import { LinkedText } from './LinkedText'

export function EventCard({
  event,
  onDone,
}: {
  event: CalendarEvent
  onDone: () => void
}) {
  const { t } = useTranslation()
  const { data: details, isLoading } = useEventDetails(event.id)
  const own = ownTime(event, details?.zone ?? null)
  const page = details?.page ?? null

  return (
    <div className="flex flex-col gap-3 text-ui">
      <div className="flex flex-col gap-1">
        <div className="flex items-baseline gap-2">
          <span
            className="size-2.5 shrink-0 rounded-full"
            style={{ background: event.color }}
          />
          <h2 className="line-clamp-3 min-w-0 font-semibold break-words">
            {event.title}
          </h2>
        </div>
        <p className="tabular-nums">{whenLabel(event)}</p>
        {own && (
          <p className="text-xs text-muted-foreground tabular-nums">
            {t('events.ownTime', own)}
          </p>
        )}
        {event.location && (
          <p className="line-clamp-2 break-words text-muted-foreground">
            <LinkedText text={event.location} />
          </p>
        )}
      </div>

      {details?.description && (
        <p className="max-h-44 overflow-y-auto text-xs break-words whitespace-pre-wrap">
          <LinkedText text={details.description} />
        </p>
      )}
      {page && page !== details?.meeting && (
        <p className="truncate text-xs">
          <LinkedText text={page} />
        </p>
      )}

      {!isLoading && details && (
        <Actions event={event} details={details} onDone={onDone} />
      )}

      {details && (
        <p className="truncate text-xs text-muted-foreground">
          {details.organizer
            ? t('events.from', {
                calendar: details.calendar,
                organizer: details.organizer,
              })
            : details.calendar}
        </p>
      )}
    </div>
  )
}

function Actions({
  event,
  details,
  onDone,
}: {
  event: CalendarEvent
  details: EventDetails
  onDone: () => void
}) {
  const { t } = useTranslation()
  const put = usePutEventTasks()
  const undo = useUndoAndTell()
  const selectTask = useUIStore(state => state.selectTask)
  const { taskId } = event
  const { meeting, key, calendar } = details

  const makeTask = () => {
    onDone()
    // A promise, not mutate's callbacks: the card is closed by then.
    put.mutateAsync([eventTask({ ...event, meeting, key }, calendar, t)]).then(
      change =>
        notice(t('events.taskMade', { title: event.title }), {
          action:
            change === null
              ? undefined
              : { label: t('undo.undo'), onClick: () => undo(change) },
        }),
      error => toast.error(errorText(error))
    )
  }

  return (
    <div className="flex flex-wrap gap-2">
      {meeting && (
        <Button size="sm" onClick={() => void openUrl(meeting)}>
          {t('events.join')}
        </Button>
      )}
      {taskId !== null ? (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            onDone()
            selectTask(taskId)
          }}
        >
          {t('events.openTask')}
        </Button>
      ) : (
        // Events downloaded by an older version have no key until the next download.
        key !== '' && (
          <Button size="sm" variant="secondary" onClick={makeTask}>
            {t('events.makeTask')}
          </Button>
        )
      )}
    </div>
  )
}
