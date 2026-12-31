/**
 * Pure presentational bars and milestone diamonds rendered inside a GanttRow
 * track. Pointer drag/resize state and date clamping live in GanttRow; this
 * module only renders the resulting geometry and forwards pointer events.
 */
import type { PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { barRect, dateToX, type GanttRange } from './layout'
import type { GanttMilestone, GanttRow } from './model'

// ---------------------------------------------------------------------------
// Types

export type DragMode = 'move' | 'resize-start' | 'resize-end' | 'resize-phase'
export interface DragHandlers {
  onStart: (e: PointerEvent<HTMLElement>, mode: DragMode) => void
  onMove: (e: PointerEvent<HTMLElement>) => void
  onEnd: (e: PointerEvent<HTMLElement>) => void
  onCancel: () => void
}
interface BarBase {
  row: GanttRow
  range: GanttRange
  dayWidth: number
}

// ---------------------------------------------------------------------------
// Small helpers

const pos = (r: { left: number; width: number }) => ({
  insetInlineStart: r.left,
  width: r.width,
})

function ResizeHandle(p: {
  edge: 'start' | 'end'
  mode: DragMode
  handlers: DragHandlers
  testId?: string
}) {
  return (
    <div
      className={`gantt-resize-handle gantt-resize-handle-${p.edge}`}
      data-testid={p.testId}
      onPointerDown={e => p.handlers.onStart(e, p.mode)}
      onPointerMove={p.handlers.onMove}
      onPointerUp={p.handlers.onEnd}
      onPointerCancel={p.handlers.onCancel}
    />
  )
}

// ---------------------------------------------------------------------------
// Bar & milestone components

export function Milestones(p: {
  milestones?: GanttMilestone[]
  range: GanttRange
  dayWidth: number
  onClick?: () => void
}) {
  const { t } = useTranslation()
  if (!p.milestones?.length) return null
  return p.milestones.map(m => (
    <div
      key={m.id}
      className={cn(
        'gantt-diamond',
        m.kind === 'deadline' && 'gantt-diamond-deadline',
        p.onClick && 'cursor-pointer'
      )}
      style={{
        insetInlineStart: dateToX(m.date, p.range, p.dayWidth) + p.dayWidth / 2,
      }}
      title={
        m.kind === 'deadline'
          ? `${t('gantt.deadline')}: ${m.date}`
          : `${m.label}: ${m.date}`
      }
      onClick={p.onClick}
    />
  ))
}

export function ProjectBar({
  row,
  range,
  dayWidth,
  onOpenProject,
}: BarBase & { onOpenProject?: (projectId: number) => void }) {
  const { t } = useTranslation()
  const main =
    row.startDate && row.endDate
      ? barRect(row.startDate, row.endDate, range, dayWidth)
      : null
  // Avoid overlapping the last day of the main bar when buffer starts on endDate.
  const buf =
    row.bufferStart && row.bufferEnd
      ? (() => {
          const left =
            dateToX(row.bufferStart, range, dayWidth) +
            (row.endDate === row.bufferStart ? dayWidth : 0)
          const width =
            dateToX(row.bufferEnd, range, dayWidth) + dayWidth - left
          return width > 0 ? { left, width } : null
        })()
      : null
  const pct = Math.min(100, Math.max(0, Math.round((row.progress ?? 0) * 100)))

  return (
    <>
      {main && (
        <div
          className="gantt-bar-project"
          style={pos(main)}
          title={`${row.title} (${row.startDate} – ${row.endDate})`}
          onClick={() =>
            row.projectId !== undefined && onOpenProject?.(row.projectId)
          }
        >
          {pct > 0 && (
            <div
              className="gantt-bar-project-progress"
              style={{ width: `${pct}%` }}
            />
          )}
        </div>
      )}
      {buf && (
        <div
          className="gantt-bar-buffer"
          style={pos(buf)}
          title={`${t('gantt.buffer')}: ${row.bufferStart} – ${row.bufferEnd}`}
        />
      )}
      <Milestones
        milestones={row.milestones}
        range={range}
        dayWidth={dayWidth}
      />
    </>
  )
}

export function PhaseBar(
  p: BarBase & {
    endDate: string
    dragging: boolean
    canResize: boolean
    dragHandlers: DragHandlers
  }
) {
  const { row, range, dayWidth } = p
  if (!row.startDate || !p.endDate) return null
  const rect = barRect(row.startDate, p.endDate, range, dayWidth)
  return (
    <div
      className={cn('gantt-bar-phase', p.dragging && 'gantt-bar-dragging')}
      style={pos(rect)}
      title={`${row.title} (${row.startDate} – ${p.endDate})`}
    >
      {rect.width >= 56 && (
        <span className="truncate text-[0.6875rem] font-medium text-foreground/85">
          {row.title}
        </span>
      )}
      {p.canResize && (
        <ResizeHandle
          edge="end"
          mode="resize-phase"
          handlers={p.dragHandlers}
          testId={`phase-resize-end-${row.moduleId}`}
        />
      )}
    </div>
  )
}

export function TaskBar(
  p: BarBase & {
    preview: { start: string; end: string }
    dragging: boolean
    selected: boolean
    canMove: boolean
    canResize: boolean
    dragHandlers: DragHandlers
    onSelect: () => void
  }
) {
  const { row, range, dayWidth, preview, dragHandlers: h } = p
  const { t } = useTranslation()
  if (!preview.start || !preview.end) return null

  const rect = barRect(preview.start, preview.end, range, dayWidth)
  const span =
    preview.start === preview.end
      ? preview.start
      : `${preview.start} – ${preview.end}`
  const title = p.canMove
    ? `${row.title} (${span}) · ${t('gantt.dragHint')}`
    : `${row.title} (${span})`

  return (
    <div
      role="button"
      tabIndex={0}
      data-testid={`gantt-task-bar-${row.taskId}`}
      data-done={row.done || undefined}
      data-overdue={row.overdue || undefined}
      data-selected={p.selected || undefined}
      className={cn('gantt-bar-task', p.dragging && 'gantt-bar-dragging')}
      style={pos(rect)}
      title={title}
      onPointerDown={e => p.canMove && h.onStart(e, 'move')}
      onPointerMove={h.onMove}
      onPointerUp={h.onEnd}
      onPointerCancel={h.onCancel}
      onClick={p.onSelect}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          p.onSelect()
        }
      }}
    >
      {p.canResize && (
        <ResizeHandle edge="start" mode="resize-start" handlers={h} />
      )}
      {row.done && <CheckIcon className="size-3 shrink-0" />}
      {rect.width >= 44 && <span className="truncate">{row.title}</span>}
      {p.canResize && (
        <ResizeHandle edge="end" mode="resize-end" handlers={h} />
      )}
    </div>
  )
}

export function SubmissionBar({
  row,
  range,
  dayWidth,
  onOpenSubmission,
}: BarBase & { onOpenSubmission?: (submissionId: number) => void }) {
  const span =
    row.startDate && row.endDate
      ? barRect(row.startDate, row.endDate, range, dayWidth)
      : null
  const onOpen =
    row.submissionId !== undefined && onOpenSubmission
      ? () => onOpenSubmission(row.submissionId as number)
      : undefined
  return (
    <>
      {span && (
        <div
          className="gantt-bar-submission"
          style={pos(span)}
          title={row.subtitle ? `${row.title} · ${row.subtitle}` : row.title}
          onClick={onOpen}
        />
      )}
      <Milestones
        milestones={row.milestones}
        range={range}
        dayWidth={dayWidth}
        onClick={onOpen}
      />
    </>
  )
}
