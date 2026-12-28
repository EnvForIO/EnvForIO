/**
 * What the Library page remembers while the app runs: the part of the
 * library shown, the search, the selection, the open collections, and the sync under way or just done
 * (here and not in the page, because Ctrl+K also starts one).
 */
import { create } from 'zustand'
import { devtools } from 'zustand/middleware'
import { useUIStore } from '@/store/ui-store'
import type { ReadingStatus, ZoteroStatus } from '@/lib/tauri-bindings'
import { NOTHING, type Selection } from '@/lib/selection'

export type LibraryView =
  | { kind: 'all' }
  | { kind: 'own' } // only in EnvForIO
  | { kind: 'status'; status: ReadingStatus }
  | { kind: 'library'; id: number } // 0 = My Library, else a group's id
  | { kind: 'collection'; key: string }

/** Under this name a library is in `expanded`. */
export const libraryKey = (id: number) => `library ${id}`

export const LIBRARY_ORDERS = ['added', 'year', 'author', 'title'] as const
export type LibraryOrder = (typeof LIBRARY_ORDERS)[number]

const ORDER_KEY = 'library-order'

function savedOrder(): LibraryOrder {
  try {
    const saved = localStorage.getItem(ORDER_KEY)
    return LIBRARY_ORDERS.find(order => order === saved) ?? 'added'
  } catch {
    return 'added'
  }
}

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

/** The page without Zotero (`OwnPapers`). */
export interface OwnShown {
  status: ReadingStatus | null
  search: string
  id: number | null // the selected paper
}
export const EVERYTHING: OwnShown = { status: null, search: '', id: null }

interface LibraryState {
  syncing: boolean
  outcome: SyncOutcome | null
  view: LibraryView
  typed: string // the search
  chosen: Selection
  /** The map shows, also with a paper picked: then which one it is. */
  onMap: boolean
  own: OwnShown
  /** How far the list was scrolled, and which list that was. */
  scrolled: { list: string; top: number }
  /** The row to scroll to, after going back to it. */
  reveal: string | null
  /** The column of collections. Where there is no room for it, it is folded
   *  whatever this says: see `ViewsToggle`. */
  columnOpen: boolean
  /** The libraries and collections whose own collections are shown. */
  expanded: string[]
  /** A collection also has what is in the ones below it, as Zotero's "Show
   *  Items from Subcollections". Remembered on this PC. */
  includeBelow: boolean
  /** How the list is sorted. Remembered on this PC. */
  order: LibraryOrder
  /** The choice of an idea to link the selected papers to is open. */
  linking: boolean
  /** The Zotero item the Library opens with, as `focusPaperId` is for papers. */
  focusItemKey: string | null

  startSync: () => void
  endSync: (outcome: SyncOutcome | null) => void
  dismissOutcome: () => void
  setView: (view: LibraryView) => void
  toggleColumn: () => void
  toggleExpanded: (key: string) => void
  toggleBelow: () => void
  setOrder: (order: LibraryOrder) => void
  setLinking: (linking: boolean) => void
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
      typed: '',
      chosen: NOTHING,
      onMap: false,
      own: EVERYTHING,
      scrolled: { list: '', top: 0 },
      reveal: null,
      columnOpen: true,
      expanded: [libraryKey(0)],
      includeBelow: savedBelow(),
      order: savedOrder(),
      linking: false,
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
      setOrder: order => {
        try {
          localStorage.setItem(ORDER_KEY, order)
        } catch {
          // Only a convenience: the next start sorts by date again.
        }
        set({ order }, undefined, 'setOrder')
      },
      setLinking: linking => set({ linking }, undefined, 'setLinking'),
      openItem: key => {
        useUIStore.getState().openPage('papers')
        useUIStore.setState({ focusPaperId: null }) // it would go before this
        set({ focusItemKey: key }, undefined, 'openItem')
      },
      leaveLinked: () => {
        useUIStore.setState({ focusPaperId: null })
        set({ focusItemKey: null, reveal: null }, undefined, 'leaveLinked')
      },
    }),
    { name: 'library-store' }
  )
)

/** One part of the page to read and set, as with `useState`. */
export function useLibraryPart<K extends 'typed' | 'chosen' | 'onMap' | 'own'>(
  part: K
) {
  const value = useLibraryStore(state => state[part])
  const set = (
    next: LibraryState[K] | ((now: LibraryState[K]) => LibraryState[K])
  ) =>
    useLibraryStore.setState(state => ({
      [part]: typeof next === 'function' ? next(state[part]) : next,
    }))
  return [value, set] as const
}
