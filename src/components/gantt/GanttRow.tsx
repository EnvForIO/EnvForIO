/**
 * Single row in the Gantt timeline: sticky label column on the start edge
 * (indent, collapse chevron, color dot, title, progress/undated pill) paired
 * with the scrollable bar track and pointer drag/resize orchestration.
 *
 * Bar visuals live in `GanttBars.tsx`; this file owns the row shell and
 * pointer-capture drag lifecycle so a real drag suppresses the trailing click.
 */
import { type CSSProperties, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDownIcon, ChevronRightIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  PhaseBar,
  ProjectBar,
  SubmissionBar,
  TaskBar,
  type DragHandlers,
  type DragMode,
} from './GanttBars'
import { barRect, deltaPxToDays, shiftDate, type GanttRange } from './layout'
import type { GanttRow as GanttRowModel } from './model'

const DEPTH_PAD = ['ps-2.5', 'ps-6', 'ps-10'] as const

const TITLE_TONE: Record<GanttRowModel['kind'], string> = {
  project: 'font-semibold text-foreground',
  group: 'font-semibold text-foreground',
  phase: 'font-medium text-foreground/90',
  task: 'text-foreground/85',
  submission: 'text-foreground/85',
}

// ---------------------------------------------------------------------------
// Types & helpers

interface DragState {
  mode: DragMode
  startX: number
  deltaDays: number
}

export interface GanttRowProps {
  row: GanttRowModel
  range: GanttRange
  dayWidth: number
  totalWidth: number
  collapsed: boolean
  selected: boolean
  onToggleCollapse: (rowId: string) => void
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
}

function applyDrag(start: string, end: string, mode: DragMode, delta: number) {
  if (mode === 'move')
    return { start: shiftDate(start, delta), end: shiftDate(end, delta) }
  if (mode === 'resize-start') {
    const s = shiftDate(start, delta)
    return { start: s > end ? end : s, end }
  }
  const e = shiftDate(end, delta)
  return { start, end: e < start ? start : e }
}

// ---------------------------------------------------------------------------
// Component

export function GanttRow(props: GanttRowProps) {
  const { row, range, dayWidth, totalWidth, collapsed, selected } = props
  const { t } = useTranslation()
  const [drag, setDrag] = useState<DragState | null>(null)
  const suppressClickRef = useRef(false)
  const isUndated = !row.startDate && !row.milestones?.length

  const handleLabelClick = () => {
    if (row.kind === 'project' && row.projectId !== undefined)
      props.onOpenProject?.(row.projectId)
    else if (row.kind === 'submission' && row.submissionId !== undefined)
      props.onOpenSubmission?.(row.submissionId)
    else if (row.kind === 'task' && row.taskId !== undefined)
      props.onSelectTask?.(row.taskId)
    else if (row.hasChildren) props.onToggleCollapse(row.id)
  }

  const commitDrag = (mode: DragMode, deltaDays: number) => {
    if (mode === 'move') {
      if (row.taskId !== undefined) props.onMoveTask?.(row.taskId, deltaDays)
      return
    }
    if (!row.startDate || !row.endDate) return
    const next = applyDrag(row.startDate, row.endDate, mode, deltaDays)
    if (mode === 'resize-start' && next.start !== row.startDate) {
      if (row.taskId !== undefined)
        props.onResizeTask?.(row.taskId, 'start', next.start)
    } else if (mode === 'resize-end' && next.end !== row.endDate) {
      if (row.taskId !== undefined)
        props.onResizeTask?.(row.taskId, 'end', next.end)
    } else if (mode === 'resize-phase' && next.end !== row.endDate) {
      if (row.moduleId !== undefined)
        props.onResizePhase?.(row.moduleId, next.end)
    }
  }

  const dragHandlers: DragHandlers = {
    onStart: (e, mode) => {
      if (e.button !== 0) return
      e.stopPropagation()
      suppressClickRef.current = false
      e.currentTarget.setPointerCapture?.(e.pointerId)
      setDrag({ mode, startX: e.clientX, deltaDays: 0 })
    },
    onMove: e => {
      if (!drag) return
      const next = deltaPxToDays(e.clientX - drag.startX, dayWidth)
      if (next !== drag.deltaDays) setDrag({ ...drag, deltaDays: next })
    },
    onEnd: e => {
      if (!drag) return
      e.stopPropagation()
      e.currentTarget.releasePointerCapture?.(e.pointerId)
      const { mode, deltaDays } = drag
      setDrag(null)
      if (deltaDays === 0) return
      // Suppress the synthetic click that follows pointerup after a real drag.
      suppressClickRef.current = true
      window.setTimeout(() => (suppressClickRef.current = false), 0)
      commitDrag(mode, deltaDays)
    },
    onCancel: () => setDrag(null),
  }

  const base = { row, range, dayWidth }
  const preview =
    drag && row.startDate && row.endDate
      ? applyDrag(row.startDate, row.endDate, drag.mode, drag.deltaDays)
      : { start: row.startDate ?? '', end: row.endDate ?? '' }

  const renderBar = () => {
    if (isUndated) return null
    if (row.kind === 'project')
      return <ProjectBar {...base} onOpenProject={props.onOpenProject} />
    if (row.kind === 'phase') {
      const canResize = Boolean(
        row.resizableEnd && row.moduleId !== undefined && props.onResizePhase
      )
      return (
        <PhaseBar
          {...base}
          endDate={preview.end}
          dragging={drag?.mode === 'resize-phase'}
          canResize={canResize}
          dragHandlers={dragHandlers}
        />
      )
    }
    if (row.kind === 'task') {
      const hasId = row.taskId !== undefined
      return (
        <TaskBar
          {...base}
          preview={preview}
          dragging={Boolean(drag)}
          selected={selected}
          canMove={Boolean(row.draggable && hasId && props.onMoveTask)}
          canResize={Boolean(row.resizableEnd && hasId && props.onResizeTask)}
          dragHandlers={dragHandlers}
          onSelect={() => {
            if (suppressClickRef.current) suppressClickRef.current = false
            else if (row.taskId !== undefined) props.onSelectTask?.(row.taskId)
          }}
        />
      )
    }
    if (row.kind === 'submission')
      return (
        <SubmissionBar {...base} onOpenSubmission={props.onOpenSubmission} />
      )
    if (row.startDate && row.endDate) {
      const r = barRect(row.startDate, row.endDate, range, dayWidth)
      return (
        <div
          className="gantt-bar-submission opacity-55"
          style={{ insetInlineStart: r.left, width: r.width }}
        />
      )
    }
    return null
  }

  const Chevron = collapsed ? ChevronRightIcon : ChevronDownIcon
  const progressText =
    (row.kind === 'project' || row.kind === 'phase') && row.progress != null
      ? `${Math.round(row.progress * 100)}%`
      : null

  return (
    <div
      className="gantt-row"
      data-kind={row.kind}
      data-selected={selected || undefined}
      data-row-id={row.id}
    >
      <div
        className={cn(
          'gantt-row-label w-56 max-[900px]:w-44',
          DEPTH_PAD[row.depth]
        )}
      >
        {row.hasChildren ? (
          <button
            type="button"
            className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label={collapsed ? t('gantt.expand') : t('gantt.collapse')}
            aria-expanded={!collapsed}
            onClick={e => {
              e.stopPropagation()
              props.onToggleCollapse(row.id)
            }}
          >
            <Chevron className="size-3.5" />
          </button>
        ) : (
          <span className="w-5 shrink-0" aria-hidden="true" />
        )}
        <span
          className="size-2 shrink-0 rounded-full"
          style={{ backgroundColor: row.color }}
          aria-hidden="true"
        />
        <button
          type="button"
          className={cn(
            'min-w-0 flex-1 truncate text-start text-xs leading-snug',
            TITLE_TONE[row.kind],
            row.done && 'text-muted-foreground line-through'
          )}
          title={row.subtitle ? `${row.title} — ${row.subtitle}` : row.title}
          onClick={handleLabelClick}
        >
          {row.title}
        </button>
        {isUndated ? (
          <span className="gantt-undated-pill">{t('gantt.undated')}</span>
        ) : progressText ? (
          <span className="shrink-0 text-[0.6875rem] tabular-nums text-muted-foreground">
            {progressText}
          </span>
        ) : row.subtitle ? (
          <span className="max-w-16 shrink-0 truncate text-[0.6875rem] text-muted-foreground">
            {row.subtitle}
          </span>
        ) : null}
      </div>
      <div
        className="gantt-row-track"
        style={
          { width: totalWidth, '--gantt-color': row.color } as CSSProperties
        }
      >
        {renderBar()}
      </div>
    </div>
  )
}
