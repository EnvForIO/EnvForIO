/**
 * What is typed into "What does it say now?", for each paper, while the app
 * runs. Not in the question itself: a day that is refused is corrected on the
 * paper's page, and there, and back in the list, everything is still typed.
 */
import { create } from 'zustand'
import type { Need } from '@/lib/tauri-bindings'
import type { Due } from '../DueField'
import type { Look, News } from './steps'

export interface NoteDraft {
  news: News | null
  since: string | null // null = today
  mayReply: boolean | null // null = as is usual at such a venue
  // For each kind, so that looking at another answer loses nothing.
  dues: Partial<Record<Need, Due>>
  decisions: Partial<Record<News, string>>
  look: Look | null // null = as is usual
  /** Why it was not kept, said where the day is. */
  problem: string | null
}

export const EMPTY: NoteDraft = {
  news: null,
  since: null,
  mayReply: null,
  dues: {},
  decisions: {},
  look: null,
  problem: null,
}

interface NoteDrafts {
  drafts: Record<number, NoteDraft> // by submission
  write: (id: number, change: Partial<NoteDraft>) => void
  /** It is kept, or not wanted. */
  drop: (id: number) => void
}

export const useNoteDrafts = create<NoteDrafts>()(set => ({
  drafts: {},
  write: (id, change) =>
    set(({ drafts }) => ({
      drafts: { ...drafts, [id]: { ...(drafts[id] ?? EMPTY), ...change } },
    })),
  drop: id =>
    set(({ drafts }) => {
      const { [id]: _, ...others } = drafts
      return { drafts: others }
    }),
}))
