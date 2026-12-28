/** What the palette lists: rows in groups, whatever they open or do. */
import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import type { FoundSentence } from '@/lib/tauri-bindings'

export interface Row {
  id: string
  icon?: LucideIcon
  title: ReactNode
  /** Who and when of a paper, the project of a task, and so on. */
  byline?: string
  shortcut?: string
  /** What the pane at the right shows of it, besides its title. */
  about?: ReactNode
  /** Found by its words, not by its name. */
  sentence?: FoundSentence
  /** The name of what Enter does, where "Open" is not it. */
  action?: string
  /** The palette stays open after it. */
  stays?: boolean
  run: () => void
}

export interface Group {
  id: string // its heading is commands.group.<id>
  rank: number // of its best row, see `rankOf`
  rows: Row[]
  /** How many there are, where not all are listed. */
  total?: number
}

/** After all that is found by name, before what was typed as a new thing. */
export const SENTENCES = 100

/** The group with the best match first, so Enter opens that. */
export const byRank = (groups: Group[]): Group[] =>
  groups.filter(group => group.rows.length > 0).sort((a, b) => a.rank - b.rank) // stable: equals keep their order
