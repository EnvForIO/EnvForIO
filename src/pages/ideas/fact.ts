/** What the facts in an idea's line have in common. */
import type { Idea } from '@/lib/tauri-bindings'

/** Text that can be clicked: its wash shows under the pointer. */
export const FACT =
  'flex h-7 min-w-0 items-center gap-2 rounded-md px-2 text-ui text-muted-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent'

export interface FactProps {
  idea: Idea
  /** "+ Detail" asked for it: it is there, and open, without a value. */
  isAsked: boolean
  onLeave: () => void
}

/** How a deadline looks that is near or over. */
export const WHEN_CLASS = { late: 'text-destructive', soon: 'text-soon' }
