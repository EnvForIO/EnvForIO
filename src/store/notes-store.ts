/**
 * How the notes tree looks right now: which folders are open, where the
 * cursor is, what is being renamed and what is searched. A store, so it is the same after
 * visiting another page.
 */
import { create } from 'zustand'
import { devtools } from 'zustand/middleware'
import { movedPath } from '@/lib/note-path'

interface NotesUIState {
  openFolders: ReadonlySet<string>
  /** The row the keyboard acts on. */
  cursor: string | null
  /** The row whose name is being typed. */
  renaming: string | null
  search: string
  /** Goes up when the search was filled in from elsewhere: then the list has
   *  to be in sight. */
  searchShown: number
  /** Whether the list was opened or folded, and in which kind of window: one
   *  where it lies over the notes or not. null: as that window has it. */
  listOpen: { isOpen: boolean; isOver: boolean } | null
  /** The note whose versions lie over the notes. */
  historyOf: string | null
  /** The note that is being exported. */
  exportOf: string | null

  setListOpen: (open: NotesUIState['listOpen']) => void
  setHistoryOf: (path: string | null) => void
  setExportOf: (path: string | null) => void
  setFolderOpen: (path: string, open: boolean) => void
  openFoldersOf: (paths: string[]) => void
  setCursor: (path: string | null) => void
  setRenaming: (path: string | null) => void
  setSearch: (search: string) => void
  /** Looks for the notes with this tag. */
  showTag: (name: string) => void
  /** Follows a renamed or moved note or folder. */
  follow: (from: string, to: string) => void
  /** For another notes folder. */
  forget: () => void
}

export const useNotesStore = create<NotesUIState>()(
  devtools(
    set => ({
      openFolders: new Set<string>(),
      cursor: null,
      renaming: null,
      search: '',
      searchShown: 0,
      listOpen: null,
      historyOf: null,
      exportOf: null,

      setListOpen: open => set({ listOpen: open }, undefined, 'setListOpen'),

      setHistoryOf: path => set({ historyOf: path }, undefined, 'setHistoryOf'),

      setExportOf: path => set({ exportOf: path }, undefined, 'setExportOf'),

      setFolderOpen: (path, open) =>
        set(
          state => {
            const openFolders = new Set(state.openFolders)
            if (open) openFolders.add(path)
            else openFolders.delete(path)
            return { openFolders }
          },
          undefined,
          'setFolderOpen'
        ),

      openFoldersOf: paths =>
        set(
          state =>
            paths.every(path => state.openFolders.has(path))
              ? state
              : { openFolders: new Set([...state.openFolders, ...paths]) },
          undefined,
          'openFoldersOf'
        ),

      setCursor: path => set({ cursor: path }, undefined, 'setCursor'),

      setRenaming: path => set({ renaming: path }, undefined, 'setRenaming'),

      setSearch: search => set({ search }, undefined, 'setSearch'),

      showTag: name =>
        set(
          ({ searchShown }) => ({
            search: `#${name}`,
            searchShown: searchShown + 1,
          }),
          undefined,
          'showTag'
        ),

      follow: (from, to) =>
        set(
          state => ({
            openFolders: new Set(
              [...state.openFolders].map(path => movedPath(path, from, to))
            ),
            cursor: state.cursor && movedPath(state.cursor, from, to),
            historyOf: state.historyOf && movedPath(state.historyOf, from, to),
          }),
          undefined,
          'follow'
        ),

      forget: () =>
        set(
          {
            openFolders: new Set(),
            cursor: null,
            renaming: null,
            search: '',
            historyOf: null,
            exportOf: null,
          },
          undefined,
          'forget'
        ),
    }),
    { name: 'notes-store' }
  )
)
