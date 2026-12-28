/**
 * How wide the user made each column, remembered on this PC. The first
 * widths follow the text size; a dragged one stays as it is.
 */
import { create } from 'zustand'

export type Column =
  'sidebar' | 'noteTree' | 'collections' | 'papers' | 'ideas' | 'linkedFrom'

/** px at the default text size: at first, and the least and most. */
export const WIDTHS: Record<
  Column,
  { first: number; limits: [number, number] }
> = {
  sidebar: { first: 228, limits: [180, 340] },
  noteTree: { first: 224, limits: [172, 380] },
  collections: { first: 184, limits: [148, 300] },
  papers: { first: 336, limits: [256, 520] },
  ideas: { first: 316, limits: [252, 480] },
  linkedFrom: { first: 224, limits: [184, 340] },
}

const KEY = 'column-widths'

function saved(): Partial<Record<Column, number>> {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}) as Partial<
      Record<Column, number>
    >
  } catch {
    return {}
  }
}

interface LayoutState {
  widths: Partial<Record<Column, number>>
  /** null: back to the first width. */
  setWidth: (column: Column, px: number | null) => void
}

export const useLayoutStore = create<LayoutState>()(set => ({
  widths: saved(),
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
