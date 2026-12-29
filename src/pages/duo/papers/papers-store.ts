/**
 * Which papers the small card shows, and how: chosen by the user, or picked
 * by itself (null). Remembered on this PC.
 */
import { create } from 'zustand'
import { MOST } from './pick'

const KEY = 'duo-card-papers'

interface Kept {
  picked: number[] | null // submissions, the first on top
  hidesTitles: boolean // the desktop is seen by others
  showsScores: boolean
}

function saved(): Kept {
  let kept: Partial<Record<keyof Kept, unknown>> = {}
  try {
    kept = (JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}) as typeof kept
  } catch {
    // Unreadable: as on the first day.
  }
  const ids = Array.isArray(kept.picked)
    ? kept.picked.filter(id => Number.isInteger(id)).slice(0, MOST)
    : []
  return {
    picked: ids.length > 0 ? ids : null,
    hidesTitles: kept.hidesTitles === true,
    showsScores: kept.showsScores === true,
  }
}

interface CardPapers extends Kept {
  change: (to: Partial<Kept>) => void
}

export const useCardPapers = create<CardPapers>()((set, get) => ({
  ...saved(),
  change: to => {
    set(to)
    const { picked, hidesTitles, showsScores } = get()
    try {
      localStorage.setItem(
        KEY,
        JSON.stringify({ picked, hidesTitles, showsScores })
      )
    } catch {
      // Only a convenience: next time the card picks by itself again.
    }
  },
}))

// The card can move between mini mode and a window of its own, and each
// window has its own store.
window.addEventListener('storage', event => {
  if (event.key === KEY) useCardPapers.setState(saved())
})
