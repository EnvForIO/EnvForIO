/**
 * How each idea status looks. Labels come from the locale
 * (`ideas.status.<Status>`, `ideas.priority.<n>`).
 */
import type { IdeaFilter, IdeaStatus } from '@/lib/tauri-bindings'

export const STATUSES: IdeaStatus[] = [
  'Spark',
  'Researching',
  'InProgress',
  'Writing',
  'Submitted',
  'Done',
  'OnHold',
  'Dropped',
]

/** The work's stages are one scale of blue, that of the paper map; what is set aside
 * is grey. */
export const STATUS_COLOR: Record<IdeaStatus, string> = {
  Spark: 'var(--map-unknown)',
  Researching: 'var(--map-1)',
  InProgress: 'var(--map-2)',
  Writing: 'var(--map-3)',
  Submitted: 'var(--map-4)',
  Done: 'var(--finished)',
  OnHold: 'var(--data-sand)',
  Dropped: 'var(--data-slate)',
}

/** Its deadline is met or does not matter any more. */
export const isPastDeadlines = (status: IdeaStatus) =>
  status === 'Submitted' || status === 'Done' || status === 'Dropped'

/** The filter that shows every idea. */
export const NO_FILTER: IdeaFilter = {
  status: null,
  pinned: false,
  unfinished: false,
  tagId: null,
}
