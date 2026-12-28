/**
 * The calendar in the palette: the coming events that have every typed word,
 * and the day itself when a date was typed ("jan 15", "next week").
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarIcon } from 'lucide-react'
import { useCalendarEvents } from '@/api/calendars'
import { useToday } from '@/api/tasks'
import { bestOf } from '@/lib/commands/match'
import { readDay } from '@/lib/read-day'
import type { CalendarEvent } from '@/lib/tauri-bindings'
import { dayOf, startLabel } from '@/pages/calendar/events'
import { dateInText, shortDate } from '@/pages/tasks/dates'
import { useUIStore } from '@/store/ui-store'
import type { Group } from './rows'

const AHEAD = 366 * 86_400_000 // ms, as far as subscriptions are kept

const openDay = (date: string) => useUIStore.getState().openCalendarAt(date)

/** Of a weekly meeting only the next one. */
function nextOfEach(events: CalendarEvent[]): CalendarEvent[] {
  const seen = new Set<string>()
  return [...events]
    .sort((a, b) => a.startMs - b.startMs)
    .filter(({ calendarId, title }) => {
      const name = `${calendarId} ${title}`
      return !seen.has(name) && seen.add(name)
    })
}

export function useCalendarThings(search: string, each: number): Group[] {
  const { t } = useTranslation()
  const today = useToday()
  const [now] = useState(() => Date.now()) // when the palette opened
  const { data: events = [] } = useCalendarEvents(now, now + AHEAD)
  if (search.trim() === '') return []

  const day = readDay(search, today)
  const found = bestOf(
    nextOfEach(events),
    search,
    event => ({ name: event.title, about: event.location }),
    each
  )
  return [
    {
      id: 'day',
      rank: 1,
      rows:
        day === null
          ? []
          : [
              {
                id: `day ${day}`,
                icon: CalendarIcon,
                title: t('commandPalette.goToDay', {
                  date: dateInText(day, today),
                }),
                run: () => openDay(day),
              },
            ],
    },
    {
      id: 'events',
      rank: found[0]?.rank ?? 4,
      rows: found.map(({ thing: event }) => {
        const date = dayOf(event.startMs)
        return {
          id: `event ${event.id}`,
          icon: CalendarIcon,
          title: event.title,
          byline: [shortDate(date, today), startLabel(event, date)]
            .filter(Boolean)
            .join(', '),
          run: () => openDay(date),
        }
      }),
    },
  ]
}
