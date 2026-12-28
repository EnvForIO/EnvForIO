/**
 * Which map is open, the maps before it (for the back step), and where the
 * first one was opened from.
 */
import { create } from 'zustand'
import type { PaperMapTarget } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'

interface MapState {
  trail: PaperMapTarget[] // the last one is open
  leave: () => void
  open: (target: PaperMapTarget, leave: () => void) => void
  centre: (target: PaperMapTarget) => void
  back: () => void
}

export const useMapStore = create<MapState>()((set, get) => ({
  trail: [],
  leave: () => useUIStore.getState().openPage('papers'),

  /** Opens the map page. `leave` goes back to where the user came from. */
  open: (target, leave) => {
    set({ trail: [target], leave })
    useUIStore.getState().openPage('paperMap')
  },
  centre: target => set(state => ({ trail: [...state.trail, target] })),
  back: () => {
    const { trail, leave } = get()
    if (trail.length > 1) set({ trail: trail.slice(0, -1) })
    else leave()
  },
}))
