/**
 * What this part of the app remembers on this PC: whether the calendar shows
 * the dates of submissions, which projects were answered with "Not yet" and
 * on which day, and which offers about an idea were turned down.
 */
import { create } from 'zustand'

const KEY = 'submissions-around'

interface Saved {
  isOnCalendar: boolean
  notYet: Record<string, string> // see `askKey`: the day of the answer
  declined: string[] // offers, see `offerFor`
}

interface Kept extends Saved {
  showOnCalendar: (isOnCalendar: boolean) => void
  askTomorrow: (key: string, today: string) => void
  decline: (offer: string) => void
}

const FIRST: Saved = { isOnCalendar: true, notYet: {}, declined: [] }

function saved(): Saved {
  try {
    const text = localStorage.getItem(KEY) ?? '{}'
    return { ...FIRST, ...(JSON.parse(text) as Partial<Saved>) }
  } catch {
    return FIRST
  }
}

export const useKept = create<Kept>()((set, get) => {
  const keep = (change: Partial<Saved>) => {
    set(change)
    const { isOnCalendar, notYet, declined } = get()
    try {
      localStorage.setItem(
        KEY,
        JSON.stringify({ isOnCalendar, notYet, declined })
      )
    } catch {
      // Only a convenience: it is asked again after a restart.
    }
  }
  return {
    ...saved(),
    showOnCalendar: isOnCalendar => keep({ isOnCalendar }),
    askTomorrow: (key, today) =>
      keep({ notYet: { ...get().notYet, [key]: today } }),
    decline: offer => keep({ declined: [...get().declined, offer] }),
  }
})
