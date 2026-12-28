/**
 * Which paper's map is open, and the paper selected on it. The way back is
 * the app's own (`lib/history`).
 */
import { create } from 'zustand'
import { useUIStore } from '@/store/ui-store'

export interface MapOf {
  id: string // as in the Library's list
  title: string
}

interface MapState {
  paper: MapOf | null
  /** `on`: the centre of its map. Selected only as long as that map shows. */
  picked: { on: string | null; id: string } | null
  open: (paper: MapOf) => void
}

export const useMapStore = create<MapState>()(set => ({
  paper: null,
  picked: null,
  open: ({ id, title }) => {
    set({ paper: { id, title } })
    useUIStore.getState().openPage('paperMap')
  },
}))
