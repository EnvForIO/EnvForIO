/**
 * What the Monitor page shows: its first view, one machine or the past runs,
 * and where it is to go: to an ended run, to the GPUs found free or to one past run.
 * Kept here because a notification, a toast or a link in a note asks for it
 * from outside the page, and so that Back finds it again.
 */
import { create } from 'zustand'
import { useUIStore } from './ui-store'

interface JobState {
  /** The ended job whose line is to get the focus once it is shown. */
  landOn: number | null
  openMachine: string | null // its `targetId`
  /** The request for free GPUs is to come into view once it is shown. */
  landOnCards: boolean
  pastOpen: boolean
  /** The past run that is open. */
  openRun: number | null
  /** Goes up with each run asked for from outside: the list starts afresh. */
  asked: number
  showJob: (id: number) => void
  showCards: () => void
  landed: () => void
  setPastOpen: (open: boolean) => void
  setOpenMachine: (id: string | null) => void
  /** The page from its start, from anywhere. */
  showMonitor: () => void
  setOpenRun: (id: number | null) => void
  /** The past runs, from any page. */
  showPast: () => void
  /** One past run, open and in view, from any page. */
  showRun: (id: number) => void
}

export const useJobStore = create<JobState>()(set => ({
  landOn: null,
  openMachine: null,
  landOnCards: false,
  pastOpen: false,
  openRun: null,
  asked: 0,
  showJob: id => {
    set({ landOn: id, openMachine: null, pastOpen: false })
    useUIStore.getState().openPage('monitor')
  },
  showCards: () => {
    set({ landOnCards: true, openMachine: null, pastOpen: false })
    useUIStore.getState().openPage('monitor')
  },
  landed: () => set({ landOn: null, landOnCards: false }),
  setPastOpen: open => set({ pastOpen: open, openRun: null }),
  setOpenRun: id => set({ openRun: id }),
  setOpenMachine: id => set({ openMachine: id }),
  showMonitor: () => {
    set({ openMachine: null, pastOpen: false })
    useUIStore.getState().openPage('monitor')
  },
  showPast: () => {
    set({ openMachine: null, pastOpen: true, openRun: null })
    useUIStore.getState().openPage('monitor')
  },
  showRun: id => {
    set(state => ({
      openMachine: null,
      pastOpen: true,
      openRun: id,
      asked: state.asked + 1,
    }))
    useUIStore.getState().openPage('monitor')
  },
}))
