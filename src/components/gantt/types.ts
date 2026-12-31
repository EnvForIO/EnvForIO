/**
 * Shared types for the Gantt timeline data model.
 *
 * All date fields are ISO calendar strings (`YYYY-MM-DD`). Rows are stored as a
 * flat pre-order list with `parentId` and `depth` (0..2) so collapse filtering
 * and virtualized/simple list rendering stay linear.
 */
import type { Module, Project, Submission, Task } from '@/lib/tauri-bindings'

// ---------------------------------------------------------------------------
// Timeline zoom and row kinds

export type GanttZoom = 'week' | 'month' | 'quarter'

export type GanttRowKind = 'project' | 'phase' | 'task' | 'submission' | 'group'

// ---------------------------------------------------------------------------
// Row and milestone data

export interface GanttMilestone {
  id: string
  date: string // YYYY-MM-DD
  label: string
  kind: 'deadline' | 'submission' | 'review' | 'decision' | 'due'
  color?: string
}

export interface GanttRow {
  id: string
  kind: GanttRowKind
  parentId: string | null
  depth: 0 | 1 | 2
  title: string
  subtitle?: string
  color: string
  startDate: string | null
  endDate: string | null
  bufferStart?: string | null
  bufferEnd?: string | null
  progress?: number | null // 0..1 completion ratio
  done?: boolean
  overdue?: boolean
  hasChildren?: boolean
  projectId?: number
  moduleId?: number
  taskId?: number
  submissionId?: number
  milestones?: GanttMilestone[]
  draggable?: boolean
  resizableEnd?: boolean
  taskHasScheduled?: boolean
  taskHasDue?: boolean
}

// ---------------------------------------------------------------------------
// Builder input

export interface GanttInput {
  today: string // YYYY-MM-DD
  projects: Project[]
  modulesByProject: Map<number, Module[]>
  tasksByProject: Map<number, Task[]>
  submissions?: Submission[]
  standaloneTasks?: Task[]
  singleProjectId?: number
  showCompleted?: boolean
  showSubmissions?: boolean
  labels?: {
    submissionsGroup?: string
    standaloneGroup?: string
    ungrouped?: string
    deadline?: string
    submitted?: string
    reviews?: string
    decision?: string
  }
}
