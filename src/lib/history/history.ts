/**
 * Back and forward through the whole app. It watches the stores that say
 * what is on screen, so no page has to report where it goes.
 *
 * NOTE: what a page keeps in `useState` cannot be brought back. State that
 * says what is open or selected belongs in a store and in `places.ts`.
 */
import { create } from 'zustand'
import { devtools } from 'zustand/middleware'
import { logger } from '@/lib/logger'
import { movedPath } from '@/lib/note-path'
import { movedRow, noteOf } from '@/store/note-row'
import { queryClient } from '@/lib/query-client'
import { movedIn, useGraphStore } from '@/pages/notes/graph/graph-store'
import { useMapStore } from '@/pages/papers/map/map-store'
import { useJobStore } from '@/store/job-store'
import { useLibraryStore } from '@/store/library-store'
import { useUIStore } from '@/store/ui-store'
import {
  currentPlace,
  isThere,
  nameOf,
  show,
  thingOf,
  withoutGoneTask,
  type Place,
} from './places'
import { isSame, opened, type Opened, type Thing } from './recent'
import { move, visit, type Trail } from './trail'

interface History extends Trail<Place> {
  recent: Opened[] // see `recent.ts`
}

export const useHistoryStore = create<History>()(
  devtools((): History => ({ steps: [], at: 0, recent: [] }), {
    name: 'history',
  })
)

const name = (place: Place) => nameOf(place, queryClient)

/** Takes down where the app is now. */
function note(): void {
  const now = Date.now()
  const place = currentPlace()
  useHistoryStore.setState(history => {
    const last = history.steps[history.at]?.place
    const task = place.ui.selectedTaskId
    // Only what is newly open: closing a task does not open its project.
    const isOther = !last || name(last) !== name(place)
    const things = [
      isOther ? thingOf(place, queryClient) : null,
      task !== null && task !== last?.ui.selectedTaskId
        ? { kind: 'task' as const, id: task }
        : null,
    ].filter(thing => thing !== null)
    return {
      ...visit(history, place, name, now),
      recent: things.reduce(
        (recent, thing) => opened(recent, thing, now),
        history.recent
      ),
    }
  })
}

/** The things opened last, the last one first, without what shows now. */
export function recentThings(): Thing[] {
  const place = currentPlace()
  const task = place.ui.selectedTaskId
  const shown: (Thing | null)[] = [
    thingOf(place, queryClient),
    task === null ? null : { kind: 'task', id: task },
  ]
  return useHistoryStore
    .getState()
    .recent.map(one => one.thing)
    .filter(thing => !shown.some(now => now && isSame(now, thing)))
}

/** Call once, in the main window. Returns what ends it. */
export function startHistory(): () => void {
  let isDue = false
  // Once all of it is set: one click can change several stores in turn.
  const noteSoon = () => {
    if (isDue) return
    isDue = true
    queueMicrotask(() => {
      isDue = false
      note()
    })
  }
  note()
  const stops = [
    useUIStore,
    useLibraryStore,
    useMapStore,
    useGraphStore,
    useJobStore,
  ].map(store => store.subscribe(noteSoon))
  return () => stops.forEach(stop => stop())
}

async function go(by: -1 | 1): Promise<void> {
  note()
  const before = useHistoryStore.getState()
  const from = currentPlace()
  // Asking failed: then it opens, and the page itself says what is wrong.
  const there = (place: Place) =>
    isThere(place, queryClient).catch((error: unknown) => {
      logger.warn('Could not look for a place', { error })
      return true
    })
  const after = await move(before, by, name, there)
  const target = after.steps[after.at]
  if (!target) return
  const isMoved = target.place !== before.steps[before.at]?.place
  const place = isMoved ? await withoutGoneTask(target.place) : target.place
  // The user went elsewhere meanwhile.
  if (name(currentPlace()) !== name(from)) return
  useHistoryStore.setState(after)
  if (isMoved) show(place)
}

// One after the other, so that two quick presses are two steps.
let going: Promise<void> = Promise.resolve()
export const goBack = (): Promise<void> => (going = going.then(() => go(-1)))
export const goForward = (): Promise<void> => (going = going.then(() => go(1)))

export const canGoBack = ({ at }: Trail<Place>) => at > 0
export const canGoForward = ({ steps, at }: Trail<Place>) =>
  at < steps.length - 1

/** A note or folder has another path now. */
export function followInHistory(from: string, to: string): void {
  useHistoryStore.setState(trail => ({
    steps: trail.steps.map(step => {
      const { ui, graph } = step.place
      const { noteRow } = ui
      if (graph)
        return {
          ...step,
          place: { ...step.place, graph: movedIn(graph, from, to) },
        }
      if (!noteRow) return step
      const now = movedRow(noteRow, from, to)
      const moved = { ...ui, noteRow: now, notePath: noteOf(now) }
      return { ...step, place: { ...step.place, ui: moved } }
    }),
    recent: trail.recent.map(({ thing, since }) =>
      thing.kind === 'note'
        ? { thing: { ...thing, id: movedPath(thing.id, from, to) }, since }
        : { thing, since }
    ),
  }))
}
