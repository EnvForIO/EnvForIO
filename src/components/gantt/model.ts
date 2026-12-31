/**
 * Public barrel for the Gantt data model.
 *
 * Re-exports shared types, row building, collapse filtering and drag/resize
 * date math so callers import from a single `./model` entry point.
 */
export type {
  GanttInput,
  GanttMilestone,
  GanttRow,
  GanttRowKind,
  GanttZoom,
} from './types'
export { computeTaskResize, computeTaskShift } from './drag'
export { buildGanttRows, filterVisibleRows } from './rows'
