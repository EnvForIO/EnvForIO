/**
 * What the Library page remembers while the app runs: the part of the
 * library shown, the open collections, and the sync under way or just done
 * (here and not in the page, because Ctrl+K also starts one).
 */
import { create } from 'zustand'
import { devtools } from 'zustand/middleware'
import { useUIStore } from '@/store/ui-store'
import type { ReadingStatus, ZoteroStatus } from '@/lib/tauri-bindings'

export type LibraryView =
  | { kind: 'all' }
  | { kind: 'own' } // only in EnvForIO
  | { kind: 'status'; status: ReadingStatus }
  | { kind: 'library'; id: number } // 0 = My Library, else a group's id
  | { kind: 'collection'; key: string }

/** Under this name a library is in `expanded`. */
export const libraryKey = (id: number) => `library ${id}`

const BELOW_KEY = 'library-include-below'

function savedBelow(): boolean {
  try {
    return localStorage.getItem(BELOW_KEY) === 'yes'
  } catch {
    return false
  }
}

/** How the last click on Connect or Sync went. */
export interface SyncOutcome {
  status: ZoteroStatus
  first: boolean // it connected: "650 papers" rather than "650 new"
}

interface LibraryState {
  syncing: boolean
  outcome: SyncOutcome | null
  view: LibraryView
  /** The column of collections. Closed at first where there is no room. */
  columnOpen: boolean
  /** The libraries and collections whose own collections are shown. */
  expanded: string[]
  /** A collection also has what is in the ones below it, as Zotero's "Show
   *  Items from Subcollections". Remembered on this PC. */
  includeBelow: boolean
  /** The Zotero item the Library opens with, as `focusPaperId` is for papers. */
  focusItemKey: string | null

  startSync: () => void
  endSync: (outcome: SyncOutcome | null) => void
  dismissOutcome: () => void
  setView: (view: LibraryView) => void
  toggleColumn: () => void
  toggleExpanded: (key: string) => void
  toggleBelow: () => void
  openItem: (key: string) => void
  /** The user picked something: what a link opened no longer holds. */
  leaveLinked: () => void
}

export const useLibraryStore = create<LibraryState>()(
  devtools(
    set => ({
      syncing: false,
      outcome: null,
      view: { kind: 'all' },
      columnOpen: window.innerWidth >= 1200,
      expanded: [libraryKey(0)],
      includeBelow: savedBelow(),
      focusItemKey: null,

      startSync: () =>
        set({ syncing: true, outcome: null }, undefined, 'startSync'),
      endSync: outcome =>
        set({ syncing: false, outcome }, undefined, 'endSync'),
      dismissOutcome: () => set({ outcome: null }, undefined, 'dismissOutcome'),
      setView: view => set({ view }, undefined, 'setView'),
      toggleColumn: () =>
        set(s => ({ columnOpen: !s.columnOpen }), undefined, 'toggleColumn'),
      toggleExpanded: key =>
        set(
          s => ({
            expanded: s.expanded.includes(key)
              ? s.expanded.filter(k => k !== key)
              : [...s.expanded, key],
          }),
          undefined,
          'toggleExpanded'
        ),
      toggleBelow: () =>
        set(
          s => {
            try {
              localStorage.setItem(BELOW_KEY, s.includeBelow ? 'no' : 'yes')
            } catch {
              // Only a convenience: without storage it is off again next time.
            }
            return { includeBelow: !s.includeBelow }
          },
          undefined,
          'toggleBelow'
        ),
      openItem: key => {
        useUIStore.getState().openPage('papers')
        set({ focusItemKey: key }, undefined, 'openItem')
      },
      leaveLinked: () => {
        useUIStore.setState({ focusPaperId: null })
        set({ focusItemKey: null }, undefined, 'leaveLinked')
      },
    }),
    { name: 'library-store' }
  )
)
