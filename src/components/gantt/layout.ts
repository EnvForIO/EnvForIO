/**
 * Timeline geometry for the Gantt view: range calculation, pixel coordinates,
 * bar rectangles and i18n-aware header ticks across week/month/quarter zooms.
 *
 * Notable rules:
 * - range pads before/after all row dates and clamps to a zoom-specific minimum
 *   span so empty or short timelines still fill the viewport cleanly
 * - week zoom ticks every day; month zoom ticks every Monday; quarter zoom
 *   ticks every other Monday
 */
import {
  addDays,
  daysBetween,
  formatDate,
  monthName,
  parseDate,
} from '@/lib/day-label'
import type { GanttRow, GanttZoom } from './types'

const DAY_WIDTH: Record<GanttZoom, number> = {
  week: 36, // px per day
  month: 16,
  quarter: 7,
}

const MIN_SPAN_DAYS: Record<GanttZoom, number> = {
  week: 42, // minimum visible days per zoom
  month: 90,
  quarter: 180,
}

// ---------------------------------------------------------------------------
// Types

export interface GanttRange {
  from: string // YYYY-MM-DD, inclusive
  to: string // YYYY-MM-DD, inclusive
  days: number
}

export interface GanttHeaderMonth {
  key: string
  label: string
  left: number // px
  width: number // px
}

export interface GanttHeaderTick {
  date: string // YYYY-MM-DD
  label: string
  left: number // px
  width: number // px
  isWeekend: boolean
  isToday: boolean
}

// ---------------------------------------------------------------------------
// Geometry and date math

export function dayWidthFor(zoom: GanttZoom): number {
  return DAY_WIDTH[zoom]
}

export function shiftDate(date: string, deltaDays: number): string {
  return formatDate(addDays(parseDate(date), deltaDays))
}

export function dateToX(
  date: string,
  range: GanttRange,
  dayWidth: number
): number {
  return daysBetween(parseDate(range.from), parseDate(date)) * dayWidth
}

export function barRect(
  startDate: string,
  endDate: string,
  range: GanttRange,
  dayWidth: number
): { left: number; width: number } {
  const start = startDate <= endDate ? startDate : endDate
  const end = startDate <= endDate ? endDate : startDate
  const left = dateToX(start, range, dayWidth)
  const spanDays = daysBetween(parseDate(start), parseDate(end)) + 1
  return { left, width: Math.max(spanDays, 1) * dayWidth }
}

export function deltaPxToDays(deltaPx: number, dayWidth: number): number {
  const days = Math.round(deltaPx / dayWidth)
  return days === 0 ? 0 : days // normalize -0 to 0
}

// ---------------------------------------------------------------------------
// Timeline range

export function computeTimelineRange(
  rows: GanttRow[],
  today: string,
  zoom: GanttZoom
): GanttRange {
  let earliest = today
  let latest = today

  const consider = (d: string | null | undefined) => {
    if (!d) return
    if (d < earliest) earliest = d
    if (d > latest) latest = d
  }

  for (const row of rows) {
    consider(row.startDate)
    consider(row.endDate)
    consider(row.bufferStart)
    consider(row.bufferEnd)
    if (row.milestones) {
      for (const m of row.milestones) {
        consider(m.date)
      }
    }
  }

  const padBefore = zoom === 'quarter' ? 21 : 14
  const padAfter = zoom === 'quarter' ? 45 : 30
  const from = shiftDate(earliest, -padBefore)
  let to = shiftDate(latest, padAfter)
  let days = daysBetween(parseDate(from), parseDate(to)) + 1

  const minSpan = MIN_SPAN_DAYS[zoom]
  if (days < minSpan) {
    to = shiftDate(from, minSpan - 1)
    days = minSpan
  }

  return { from, to, days }
}

// ---------------------------------------------------------------------------
// Header months and ticks

function buildMonths(
  range: GanttRange,
  zoom: GanttZoom,
  dayWidth: number
): GanttHeaderMonth[] {
  const months: GanttHeaderMonth[] = []
  const fromDate = parseDate(range.from)
  const toDate = parseDate(range.to)
  const style = zoom === 'quarter' ? 'short' : 'long'

  let year = fromDate.getFullYear()
  let month = fromDate.getMonth()

  while (
    year < toDate.getFullYear() ||
    (year === toDate.getFullYear() && month <= toDate.getMonth())
  ) {
    const firstOfMonth = new Date(year, month, 1)
    const lastOfMonth = new Date(year, month + 1, 0)
    const segStart = firstOfMonth < fromDate ? fromDate : firstOfMonth
    const segEnd = lastOfMonth > toDate ? toDate : lastOfMonth
    const left = daysBetween(fromDate, segStart) * dayWidth
    const width = (daysBetween(segStart, segEnd) + 1) * dayWidth

    months.push({
      key: `${year}-${String(month + 1).padStart(2, '0')}`,
      label: monthName(firstOfMonth, style, true),
      left,
      width,
    })

    month += 1
    if (month === 12) {
      month = 0
      year += 1
    }
  }

  return months
}

export function buildHeaderTicks(
  range: GanttRange,
  zoom: GanttZoom,
  today: string
): { months: GanttHeaderMonth[]; ticks: GanttHeaderTick[] } {
  const dayWidth = dayWidthFor(zoom)
  const months = buildMonths(range, zoom, dayWidth)
  const fromDate = parseDate(range.from)
  const ticks: GanttHeaderTick[] = []

  if (zoom === 'week') {
    for (let i = 0; i < range.days; i += 1) {
      const d = addDays(fromDate, i)
      const date = formatDate(d)
      const dow = d.getDay()
      ticks.push({
        date,
        label: String(d.getDate()),
        left: i * dayWidth,
        width: dayWidth,
        isWeekend: dow === 0 || dow === 6,
        isToday: date === today,
      })
    }
    return { months, ticks }
  }

  // Month zoom: every Monday (7-day step). Quarter zoom: Mondays every 2 weeks.
  const step = zoom === 'month' ? 7 : 14
  const firstMondayOffset = (8 - fromDate.getDay()) % 7 // getDay: 0 = Sun, 1 = Mon

  for (let i = firstMondayOffset; i < range.days; i += step) {
    const d = addDays(fromDate, i)
    const date = formatDate(d)
    const span = Math.min(step, range.days - i)
    const nextDate = formatDate(addDays(d, span))
    ticks.push({
      date,
      label: String(d.getDate()),
      left: i * dayWidth,
      width: span * dayWidth,
      isWeekend: false,
      isToday: today >= date && today < nextDate,
    })
  }

  return { months, ticks }
}
