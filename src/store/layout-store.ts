/**
 * How wide the user made each column, remembered on this PC. The first
 * widths follow the text size; a dragged one stays as it is.
 */
import { create } from 'zustand'

export type Column =
  'sidebar' | 'noteTree' | 'collections' | 'papers' | 'ideas' | 'linkedFrom'

/** px at a root of 16px: at first, and the least and most. `share`:
 * at first as much of the window's width as this, within the limits. */
export const WIDTHS: Record<
  Column,
  { first: number; limits: [number, number]; share?: number }
> = {
  sidebar: { first: 236, limits: [180, 340] },
  noteTree: { first: 272, limits: [180, 400] },
  collections: { first: 216, limits: [160, 320] },
  papers: { first: 380, limits: [300, 480], share: 0.28 },
  ideas: { first: 340, limits: [280, 480], share: 0.25 },
  linkedFrom: { first: 248, limits: [184, 340] },
}

const KEY = 'column-widths'
const SIDE_KEY = 'note-side'

function saved(): Partial<Record<Column, number>> {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}) as Partial<
      Record<Column, number>
    >
  } catch {
    return {}
  }
}

function savedSide(): boolean {
  try {
    return localStorage.getItem(SIDE_KEY) !== 'off'
  } catch {
    return true
  }
}

interface LayoutState {
  widths: Partial<Record<Column, number>>
  /** null: back to the first width. */
  setWidth: (column: Column, px: number | null) => void
  /** The outline and "Linked from" beside a note with room for them. */
  showsNoteSide: boolean
  setShowsNoteSide: (shows: boolean) => void
}

export const useLayoutStore = create<LayoutState>()(set => ({
  widths: saved(),
  showsNoteSide: savedSide(),
  setShowsNoteSide: showsNoteSide => {
    try {
      localStorage.setItem(SIDE_KEY, showsNoteSide ? 'on' : 'off')
    } catch {
      // Beside the notes again next time.
    }
    set({ showsNoteSide })
  },
  setWidth: (column, px) =>
    set(state => {
      const [least, most] = WIDTHS[column].limits
      const width =
        px === null
          ? undefined
          : Math.round(Math.min(most, Math.max(least, px)))
      const widths = { ...state.widths, [column]: width }
      try {
        localStorage.setItem(KEY, JSON.stringify(widths))
      } catch {
        // Only a convenience: the first widths are back next time.
      }
      return { widths }
    }),
}))
