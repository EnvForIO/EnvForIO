/** What an export covers, as the app writes it; its file is named in Rust. */
import { dayRange, monthName, parseDate } from '@/lib/day-label'
import type { ExportScope } from '@/lib/tauri-bindings'
import { calendarRange } from '@/pages/calendar/calendar-range'
import { shortDate } from '@/pages/tasks/dates'

export function scopeName(
  scope: ExportScope,
  project: string,
  today: string | undefined
): string {
  const range = (from: string, to: string) =>
    dayRange(
      parseDate(from),
      parseDate(to),
      today ? parseDate(today) : new Date()
    )
  switch (scope.kind) {
    case 'Project':
      return project
    case 'Day':
      return shortDate(scope.date, today)
    case 'Week': {
      const { from, to } = calendarRange('week', scope.date)
      return range(from, to)
    }
    case 'Month':
      return monthName(parseDate(scope.date), 'long', true)
    case 'Range':
      return range(scope.from, scope.to)
  }
}
