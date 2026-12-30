/**
 * An event or a to-do of a calendar as a task: planned for its day, with its
 * time and length, and a note that says where it comes from.
 */
import type { TFunction } from 'i18next'
import type { EventTask } from '@/lib/tauri-bindings'
import { clock } from '@/lib/day-label'
import { dayOf, whenLabel } from '../events'
import { inRow } from '@/i18n/words'

/** A note is read on another day, too: "Nov 20, 2026", never "Today". */
const LONG_AGO = new Date(0)

export interface Happening {
  key: string
  title: string
  location: string
  meeting: string | null
  startMs: number | null // null: a to-do without a start
  endMs: number | null
  dueMs?: number | null
  allDay: boolean
  description?: string // of a to-do, which is about what to do
}

const MOST = 24 * 60 // minutes

export function eventTask(
  e: Happening,
  calendar: string,
  t: TFunction
): EventTask {
  const startMs = e.startMs
  const endMs = e.endMs ?? startMs ?? 0
  const isTimed = startMs !== null && !e.allDay
  const minutes = isTimed ? Math.round((endMs - startMs) / 60_000) : 0
  // A slot stays within its day.
  const hasEnd = isTimed && minutes > 0 && dayOf(startMs) === dayOf(endMs)
  const span = startMs !== null && {
    startMs,
    endMs,
    allDay: e.allDay,
  }
  const facts = [e.title, span && whenLabel(span, LONG_AGO), e.location]
  const from = [t('events.taskNote', { calendar }), inRow(...facts), e.meeting]
  return {
    key: e.key,
    title: e.title,
    note: [e.description, from.filter(Boolean).join('\n')]
      .filter(Boolean)
      .join('\n\n'),
    date: startMs === null ? null : dayOf(startMs),
    start: isTimed ? clock(startMs) : null,
    end: hasEnd ? clock(endMs) : null,
    minutes: minutes > 0 ? Math.min(minutes, MOST) : null,
    due: e.dueMs ? dayOf(e.dueMs) : null,
  }
}
