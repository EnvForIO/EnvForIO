/**
 * What the Library page remembers while the app runs: the part of the
 * library shown, the open collections, and the sync under way or just done
 * (here and not in the page, because Ctrl+K also starts one).
 */
import { create } from 'zustand'
import { devtools } from 'zustand/middleware'
import type { ReadingStatus, ZoteroStatus } from '@/lib/tauri-bindings'

export type LibraryView =
  | { kind: 'all' }
  | { kind: 'own' } // only in EnvForIO
  | { kind: 'status'; status: ReadingStatus }
  | { kind: 'collection'; key: string }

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
  /** Keys of the collections whose own collections are shown. */
  expanded: string[]

  startSync: () => void
  endSync: (outcome: SyncOutcome | null) => void
  dismissOutcome: () => void
  setView: (view: LibraryView) => void
  toggleColumn: () => void
  toggleExpanded: (key: string) => void
}

export const useLibraryStore = create<LibraryState>()(
  devtools(
    set => ({
      syncing: false,
      outcome: null,
      view: { kind: 'all' },
      columnOpen: window.innerWidth >= 1200,
      expanded: [],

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
    }),
    { name: 'library-store' }
  )
)
