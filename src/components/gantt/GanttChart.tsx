/**
 * Interactive Gantt chart shell: toolbar (filter pills, Today jump, zoom
 * switcher), sticky two-tier timeline header, weekend/today grid layers, and
 * collapsible rows. Used by both CalendarGantt (all projects) and ProjectGantt
 * (single project).
 *
 * Scrolls instantly to `focusDate ?? today` on first data load, then smoothly
 * whenever zoom or focusDate changes.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/ui/segmented'
import { cn } from '@/lib/utils'
import {
  buildHeaderTicks,
  computeTimelineRange,
  dateToX,
  dayWidthFor,
} from './layout'
import {
  filterVisibleRows,
  type GanttRow as GanttRowModel,
  type GanttZoom,
} from './model'
import { GanttRow } from './GanttRow'
import './gantt.css'

const ZOOMS: GanttZoom[] = ['week', 'month', 'quarter']

// ---------------------------------------------------------------------------
// Types

export interface GanttChartProps {
  rows: GanttRowModel[]
  today: string
  zoom: GanttZoom
  onZoomChange: (zoom: GanttZoom) => void
  focusDate?: string | null
  showCompleted: boolean
  onShowCompletedChange: (show: boolean) => void
  showSubmissions?: boolean
  onShowSubmissionsChange?: (show: boolean) => void
  hideSubmissionsToggle?: boolean
  selectedTaskId?: number | null
  onSelectTask?: (taskId: number) => void
  onOpenProject?: (projectId: number) => void
  onOpenSubmission?: (submissionId: number) => void
  onMoveTask?: (taskId: number, deltaDays: number) => void
  onResizeTask?: (
    taskId: number,
    edge: 'start' | 'end',
    newDate: string
  ) => void
  onResizePhase?: (moduleId: number, newEndDate: string) => void
  emptyMessage?: string
  className?: string
}

// ---------------------------------------------------------------------------
// Component

export function GanttChart(props: GanttChartProps) {
  const { rows, today, zoom, focusDate, showCompleted } = props
  const { t } = useTranslation()
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const scrollRef = useRef<HTMLDivElement>(null)
  const didInitialScrollRef = useRef(false)

  const visibleRows = filterVisibleRows(rows, collapsed)
  const dayWidth = dayWidthFor(zoom)
  const range = computeTimelineRange(rows, today, zoom)
  const totalWidth = range.days * dayWidth
  const { months, ticks } = buildHeaderTicks(range, zoom, today)
  const todayX = dateToX(today, range, dayWidth) + dayWidth / 2

  const scrollToDate = (date: string, behavior: ScrollBehavior) => {
    const el = scrollRef.current
    if (!el || typeof el.scrollTo !== 'function') return
    const x = dateToX(date, range, dayWidth) + dayWidth / 2
    const sidebarWidth = el.clientWidth > 0 && el.clientWidth <= 900 ? 176 : 224
    const viewportTrack = Math.max(0, el.clientWidth - sidebarWidth)
    const targetLeft = Math.max(0, x - viewportTrack / 2)
    el.scrollTo({ left: targetLeft, behavior })
  }

  const hasRows = rows.length > 0

  useEffect(() => {
    if (!hasRows || !scrollRef.current) return
    const target = focusDate ?? today
    const behavior: ScrollBehavior = didInitialScrollRef.current
      ? 'smooth'
      : 'instant'
    didInitialScrollRef.current = true
    scrollToDate(target, behavior)
    // Scroll when the target date, zoom scale, or initial row data arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusDate, zoom, today, hasRows])

  const handleToggleCollapse = (rowId: string) => {
    setCollapsed(prev => {
      const next = new Set(prev)
      if (next.has(rowId)) next.delete(rowId)
      else next.add(rowId)
      return next
    })
  }

  return (
    <div className={cn('gantt-root', props.className)}>
      <div className="gantt-toolbar">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            className="gantt-pill-toggle"
            aria-pressed={showCompleted}
            onClick={() => props.onShowCompletedChange(!showCompleted)}
          >
            {t('gantt.showDone')}
          </button>
          {!props.hideSubmissionsToggle && props.onShowSubmissionsChange && (
            <button
              type="button"
              className="gantt-pill-toggle"
              aria-pressed={Boolean(props.showSubmissions)}
              onClick={() =>
                props.onShowSubmissionsChange?.(!props.showSubmissions)
              }
            >
              {t('gantt.showSubmissions')}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => scrollToDate(today, 'smooth')}
          >
            {t('gantt.today')}
          </Button>
          <Segmented
            value={zoom}
            options={ZOOMS.map(z => ({
              value: z,
              label: t(`gantt.zoom.${z}`),
            }))}
            onChange={props.onZoomChange}
            label={t('gantt.zoomLabel')}
          />
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-12 text-center text-sm text-muted-foreground">
          {props.emptyMessage ?? t('gantt.empty')}
        </div>
      ) : (
        <div ref={scrollRef} className="gantt-scroll">
          <div className="gantt-canvas">
            <div className="gantt-header">
              <div className="gantt-corner w-56 max-[900px]:w-44" />
              <div
                className="gantt-timeline-header"
                style={{ width: totalWidth }}
              >
                <div className="gantt-header-tier-top">
                  {months.map(m => (
                    <div
                      key={m.key}
                      className="gantt-tick-top"
                      style={{ insetInlineStart: m.left, width: m.width }}
                    >
                      {m.label}
                    </div>
                  ))}
                </div>
                <div className="gantt-header-tier-bottom">
                  {ticks.map(tick => (
                    <div
                      key={tick.date}
                      className="gantt-tick-bottom"
                      data-weekend={tick.isWeekend || undefined}
                      data-today={tick.isToday || undefined}
                      style={{ insetInlineStart: tick.left, width: tick.width }}
                    >
                      {tick.label}
                    </div>
                  ))}
                </div>
                <div
                  className="gantt-today-dot"
                  style={{ insetInlineStart: todayX }}
                  aria-hidden="true"
                />
              </div>
            </div>

            <div className="gantt-body">
              <div
                className="gantt-grid-layer start-56 max-[900px]:start-44"
                style={{ width: totalWidth }}
                aria-hidden="true"
              >
                {ticks.map(tick => (
                  <div key={tick.date}>
                    {tick.isWeekend && (
                      <div
                        className="gantt-weekend-band"
                        style={{
                          insetInlineStart: tick.left,
                          width: tick.width,
                        }}
                      />
                    )}
                    <div
                      className="gantt-grid-line"
                      style={{ insetInlineStart: tick.left }}
                    />
                  </div>
                ))}
              </div>

              <div
                className="gantt-today-layer start-56 max-[900px]:start-44"
                style={{ width: totalWidth }}
                aria-hidden="true"
              >
                <div
                  className="gantt-today-line"
                  style={{ insetInlineStart: todayX }}
                />
              </div>

              {visibleRows.map(row => (
                <GanttRow
                  key={row.id}
                  row={row}
                  range={range}
                  dayWidth={dayWidth}
                  totalWidth={totalWidth}
                  collapsed={collapsed.has(row.id)}
                  selected={
                    row.kind === 'task' &&
                    props.selectedTaskId != null &&
                    row.taskId === props.selectedTaskId
                  }
                  onToggleCollapse={handleToggleCollapse}
                  onSelectTask={props.onSelectTask}
                  onOpenProject={props.onOpenProject}
                  onOpenSubmission={props.onOpenSubmission}
                  onMoveTask={props.onMoveTask}
                  onResizeTask={props.onResizeTask}
                  onResizePhase={props.onResizePhase}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
