/**
 * External calendars (read-only: ICS subscriptions and imported files), and
 * making tasks of their events: the only place the frontend calls their
 * commands. Rust refreshes subscriptions on start and every hour and says so
 * with `calendars-changed`; `useCalendarSync` listens, in every window.
 *
 * Events are under ['tasks', ...]: an event knows the task made from it, so
 * any change of a task can change it. And meetings can take time off a day,
 * so a change of a calendar asks for the plans (also there) again.
 */
import { useQuery } from '@tanstack/react-query'
import { emit } from '@tauri-apps/api/event'
import { open } from '@tauri-apps/plugin-dialog'
import { useInvalidateOn } from '@/hooks/useInvalidateOn'
import {
  commands,
  unwrapResult,
  type CalendarImport,
  type EventTask,
  type IcsSource,
} from '@/lib/tauri-bindings'
import { stored, withShown } from '@/lib/user-colors'
import { useInvalidatingMutation } from './mutation'
import { taskKeys, useTaskMutation } from './tasks'

const KEY = ['calendars'] as const
const CHANGED = 'calendars-changed'

export const useCalendars = () =>
  useQuery({
    queryKey: [...KEY, 'list'],
    queryFn: async () =>
      withShown(unwrapResult(await commands.listCalendars())),
  })

export const useCalendarEvents = (fromMs: number, toMs: number) =>
  useQuery({
    queryKey: [...taskKeys.all, 'events', fromMs, toMs],
    queryFn: async () =>
      withShown(unwrapResult(await commands.listCalendarEvents(fromMs, toMs))),
  })

/** What an event's card shows besides the event. */
export const useEventDetails = (id: number) =>
  useQuery({
    queryKey: [...taskKeys.all, 'event', id],
    queryFn: async () => unwrapResult(await commands.getEventDetails(id)),
  })

/** Refetches calendars and events when Rust or another window changed them. */
export function useCalendarSync(): void {
  useInvalidateOn(CHANGED, KEY)
  useInvalidateOn(CHANGED, taskKeys.all)
}

/** A change of the calendars, told to every window. */
function useCalendarMutation<Args, Out>(run: (args: Args) => Promise<Out>) {
  return useInvalidatingMutation([KEY, taskKeys.all], async (args: Args) => {
    const out = await run(args)
    await emit(CHANGED)
    return out
  })
}

export const useAddCalendar = () =>
  useCalendarMutation(async (a: { name: string; url: string; color: string }) =>
    unwrapResult(await commands.addCalendar(a.name, a.url, stored(a.color)))
  )

export const useUpdateCalendar = () =>
  useCalendarMutation(
    async (a: {
      id: number
      name: string
      color: string
      isVisible: boolean
      isBusy: boolean
    }) =>
      unwrapResult(
        await commands.updateCalendar(
          a.id,
          a.name,
          stored(a.color),
          a.isVisible,
          a.isBusy
        )
      )
  )

/** Resolves to the change's id, for undo. */
export const useRemoveCalendar = () =>
  useCalendarMutation(async (id: number) =>
    unwrapResult(await commands.removeCalendar(id))
  )

export const useRefreshCalendars = () =>
  useCalendarMutation(async () =>
    unwrapResult(await commands.refreshCalendars())
  )

// ---------------------------------------------------------------------------
// Files

/** Asks for .ics files with the system's dialog; empty when closed. */
export async function askForIcsFiles(): Promise<IcsSource[]> {
  const paths = await open({
    multiple: true,
    filters: [{ name: 'ICS', extensions: ['ics', 'ical', 'ifb', 'icalendar'] }],
  })
  return (paths ?? []).map(path => ({ type: 'Path', path }))
}

/** What is in a file; `offer` tells one reading from the next. */
export const useIcsPreview = (offer: number, source: IcsSource) =>
  useQuery({
    queryKey: ['ics-preview', offer],
    queryFn: async () => unwrapResult(await commands.previewIcs(source)),
    staleTime: Infinity,
    gcTime: 0, // it holds the file's text
    retry: false,
  })

export const useImportCalendar = () =>
  useCalendarMutation(async (calendar: CalendarImport) =>
    unwrapResult(
      await commands.importCalendar({
        ...calendar,
        color: stored(calendar.color),
      })
    )
  )

// ---------------------------------------------------------------------------
// Events as tasks

/** Resolves to the change's id, for undo; null when nothing changed. */
export const usePutEventTasks = () =>
  useTaskMutation(async (tasks: EventTask[]) =>
    unwrapResult(await commands.putEventTasks(tasks))
  )
