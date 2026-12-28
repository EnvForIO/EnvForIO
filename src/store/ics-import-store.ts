/**
 * Calendar files that wait to be looked at and imported, one after the
 * other: dropped on the calendar, chosen or pasted in its Calendars dialog.
 */
import { create } from 'zustand'
import type { IcsSource } from '@/lib/tauri-bindings'

export interface IcsOffer {
  id: number
  source: IcsSource
  /** The calendar to put its events in, when that was said ("Import again"). */
  into?: number
}

interface IcsImport {
  waiting: IcsOffer[]
  offer: (sources: IcsSource[], into?: number) => void
  /** The first one is dealt with. */
  next: () => void
  clear: () => void
}

let lastId = 0

export const useIcsImport = create<IcsImport>()(set => ({
  waiting: [],
  offer: (sources, into) =>
    set(({ waiting }) => ({
      waiting: [
        ...waiting,
        ...sources.map(source => ({ id: ++lastId, source, into })),
      ],
    })),
  next: () => set(({ waiting }) => ({ waiting: waiting.slice(1) })),
  clear: () => set({ waiting: [] }),
}))
