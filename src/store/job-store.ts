/**
 * Where the Monitor page is to go among the user's jobs: to an ended one's
 * result line, or to the past runs. Kept here because a notification or a
 * toast asks for it from outside the page.
 */
import { create } from 'zustand'
import { useUIStore } from './ui-store'

interface JobState {
  /** The ended job whose line is to get the focus once it is shown. */
  landOn: number | null
  pastOpen: boolean
  showJob: (id: number) => void
  landed: () => void
  setPastOpen: (open: boolean) => void
}

export const useJobStore = create<JobState>()(set => ({
  landOn: null,
  pastOpen: false,
  showJob: id => {
    set({ landOn: id, pastOpen: false })
    useUIStore.getState().openPage('monitor')
  },
  landed: () => set({ landOn: null }),
  setPastOpen: open => set({ pastOpen: open }),
}))
