/** The calendar's view (five weeks, month or week), remembered on this PC. */
import type { CalendarMode } from './calendar-range'

const KEY = 'calendar-view'
const MODES: readonly string[] = ['week', 'weeks', 'month', 'gantt']

export function savedMode(): CalendarMode {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved !== null && MODES.includes(saved)) return saved as CalendarMode
  } catch {
    // Only a convenience: without storage it opens on five weeks.
  }
  return 'weeks'
}

export function saveMode(mode: CalendarMode) {
  try {
    localStorage.setItem(KEY, mode)
  } catch {
    // As above.
  }
}
