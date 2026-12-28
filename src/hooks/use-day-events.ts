/**
 * The events of a day over its tasks, for My Day and mini mode: what is over
 * folds into "3 over", and of many still to come only the next are shown. A
 * conference day would push the tasks off the page. Events that are a task
 * are among the tasks.
 */
import { useState } from 'react'
import { useCalendarEvents, useCalendarSync } from '@/api/calendars'
import { useNow } from '@/hooks/useNow'
import type { CalendarEvent } from '@/lib/tauri-bindings'
import { dayEnd, dayStart } from '@/pages/calendar/events'

const SHOWN = 3

/** Those over by `now`, and those not, in their order. */
export function splitOver(events: CalendarEvent[], now: number) {
  const mine = events.filter(event => event.taskId === null)
  const isOver = (e: CalendarEvent) => Math.max(e.endMs, e.startMs) <= now
  return {
    over: mine.filter(isOver),
    toCome: mine.filter(event => !isOver(event)),
  }
}

export function useDayEvents(day: string) {
  const now = useNow()
  useCalendarSync()
  const { data = [] } = useCalendarEvents(dayStart(day), dayEnd(day))
  const [showsOver, setShowsOver] = useState(false)
  const [showsAll, setShowsAll] = useState(false)
  const { over, toCome } = splitOver(data, now)
  const next = showsAll ? toCome : toCome.slice(0, SHOWN)
  return {
    over: showsOver ? over : [],
    next,
    overCount: showsOver ? 0 : over.length,
    moreCount: toCome.length - next.length,
    showOver: () => setShowsOver(true),
    showAll: () => setShowsAll(true),
    isEmpty: over.length + toCome.length === 0,
  }
}
