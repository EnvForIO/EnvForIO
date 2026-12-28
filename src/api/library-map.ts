/**
 * Maps of the user's own papers: the only place the frontend calls their
 * commands. They are made on this computer from the last sync, anew each
 * time, so nothing is kept here either.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { commands, unwrapResult } from '@/lib/tauri-bindings'
import type { LibraryMapRequest, MapTarget } from '@/lib/tauri-bindings'

// Under the papers, as their notes and dates show on a map.
export const mapKey = ['papers', 'map'] as const

/** The papers of a list and how they are tied. The last map stays until the
 *  next is there, so the picture can move from one to the other. */
export const useLibraryMap = (request: LibraryMapRequest) =>
  useQuery({
    queryKey: [...mapKey, request] as const,
    queryFn: async () => unwrapResult(await commands.getLibraryMap(request)),
    placeholderData: keepPreviousData,
  })

/** One paper and those closest to it. Null once it is gone. */
export const usePaperMap = (target: MapTarget) =>
  useQuery({
    queryKey: [...mapKey, target] as const,
    queryFn: async () => unwrapResult(await commands.getPaperMap(target)),
    placeholderData: keepPreviousData,
  })
