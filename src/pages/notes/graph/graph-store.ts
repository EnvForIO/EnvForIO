/**
 * What the graph of the notes shows: all of it or what is around one thing,
 * what is picked, and what is hidden. A store, so it is the same after a look
 * at a note, and so that Back finds it again (`lib/history`).
 */
import { create } from 'zustand'
import { movedPath } from '@/lib/note-path'
import { useUIStore } from '@/store/ui-store'
import type { Kind } from './model'

export type Sort = 'links' | 'name'

interface GraphState {
  /** The thing in the middle, by its id; null: all notes. */
  centre: string | null
  steps: 1 | 2 // from the centre
  picked: string | null
  hidden: Kind[]
  /** Notes without links are left out. */
  hidesLoose: boolean
  search: string
  sort: Sort
  /** Follows a renamed or moved note or folder. */
  follow: (from: string, to: string) => void
  /** For another notes folder. */
  forget: () => void
}

const START = {
  centre: null,
  steps: 1,
  picked: null,
  hidden: [],
  hidesLoose: false,
  search: '',
  sort: 'links',
} satisfies Partial<GraphState>

const NOTE = 'note:'
/** As Rust names a note in the graph (`service/notes/graph.rs`). */
export const idOfNote = (path: string): string => NOTE + path
export const pathOf = (id: string): string | null =>
  id.startsWith(NOTE) ? id.slice(NOTE.length) : null

/** What of the graph names a note, after what was at `from` went to `to`. */
export function movedIn(
  { centre, picked }: Pick<GraphState, 'centre' | 'picked'>,
  from: string,
  to: string
) {
  const moved = (id: string | null) => {
    const path = id === null ? null : pathOf(id)
    return path === null ? id : idOfNote(movedPath(path, from, to))
  }
  return { centre: moved(centre), picked: moved(picked) }
}

/** What the pointer is on, in the list or the picture. Apart from the others,
 *  as it changes with every move of the hand. */
export const usePointed = create<{ id: string | null }>()(() => ({ id: null }))

export const useGraphStore = create<GraphState>()(set => ({
  ...START,
  follow: (from, to) => set(state => movedIn(state, from, to)),
  forget: () => set(START),
}))

/** All notes, with the open one picked. */
export function openGraph(): void {
  const { notePath, openPage } = useUIStore.getState()
  useGraphStore.setState({
    centre: null,
    picked: notePath === null ? null : idOfNote(notePath),
    search: '',
  })
  openPage('noteGraph')
}

export function openGraphAround(path: string): void {
  centreOn(idOfNote(path))
  useUIStore.getState().openPage('noteGraph')
}

export const centreOn = (id: string): void =>
  useGraphStore.setState({ centre: id, picked: null, search: '' })
