/**
 * The parts of an idea's page, and which of them have their "add" line open.
 * A part with nothing in it is not on the page: a word in one quiet row opens
 * its line, which shows the part.
 */
import { useState } from 'react'
import { keptText } from '@/hooks/use-kept-text'
import type { IdeaSection } from '@/store/ui-store'

/** `log` is Results and `problems` Open questions, as they are in the store. */
export type PartName = Exclude<IdeaSection, 'progress'> | 'linked' | 'links'
export type AddPart = Exclude<PartName, 'notes' | 'linked'>

const ADD_PARTS: AddPart[] = ['log', 'problems', 'todos', 'papers', 'links']

export const partId = (name: PartName) => `idea-${name}`

/** Under which its half typed line is kept, see `useKeptText`. */
export const lineKey = (ideaId: number, part: AddPart) => `${part} ${ideaId}`

export interface Line {
  /** null: closed; 0: open, for what was typed before; more: asked for. */
  focus: number | null
  open: () => void
  close: () => void
}

export function useAddLines(ideaId: number): (part: AddPart) => Line {
  const [lines, setLines] = useState<Partial<Record<AddPart, number>>>(() =>
    Object.fromEntries(
      ADD_PARTS.filter(part => keptText(lineKey(ideaId, part)) !== '').map(
        part => [part, 0]
      )
    )
  )
  return part => ({
    focus: lines[part] ?? null,
    open: () => setLines(now => ({ ...now, [part]: (now[part] ?? 0) + 1 })),
    close: () => setLines(now => ({ ...now, [part]: undefined })),
  })
}

/** The first few, and the rest; never a rest of one, which would take the
 *  line that says so. */
export const split = <T>(items: T[], most: number): [T[], T[]] =>
  items.length <= most + 1
    ? [items, []]
    : [items.slice(0, most), items.slice(most)]
