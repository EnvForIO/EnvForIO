/** What the rows of the timeline share. */
import type { DECISIONS } from '../dates'

export type Decided = keyof typeof DECISIONS

/** The step a decision came with; null: that step has none. */
export const decidedBy = (what: string): Decided | null =>
  what === 'RevisionAsked' || what === 'Accepted' || what === 'Rejected'
    ? what
    : null

/** A date at the end of a row: its wash reaches past the column's edge. */
export const DATE_FACT =
  '-me-2 shrink-0 rounded-md px-2 py-0.5 text-ui tabular-nums hover:bg-accent data-[state=open]:bg-accent'
