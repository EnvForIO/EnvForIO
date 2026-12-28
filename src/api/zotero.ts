/**
 * The user's Zotero library: the only place the frontend calls the Zotero
 * commands. The queries read the copy of the last sync. `syncZotero` is the
 * only thing here that asks Zotero, so call it only for a click: never on
 * opening a page, on focus or on a timer.
 *
 * The keys are under ['papers'], as an item shows the paper it is: every
 * write to papers then refetches them too.
 */
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import { writeText } from '@tauri-apps/plugin-clipboard-manager'
import { toast } from 'sonner'
import {
  commands,
  unwrapResult,
  type PaperUpdate,
  type ZoteroTarget,
} from '@/lib/tauri-bindings'
import { useLibraryStore } from '@/store/library-store'
import { useInvalidatingMutation } from './mutation'
import { errorText, paperKeys } from './papers'

const zoteroKeys = {
  status: ['papers', 'zotero', 'status'] as const,
  items: (collection: string | null) =>
    ['papers', 'zotero', 'items', collection] as const,
  item: (key: string | null) => ['papers', 'zotero', 'item', key] as const,
  collections: ['papers', 'zotero', 'collections'] as const,
}

/** Whether a library is connected, and when it was last read. */
export const useZoteroStatus = () =>
  useQuery({
    queryKey: zoteroKeys.status,
    queryFn: async () => unwrapResult(await commands.zoteroStatus()),
  })

/** Every item, or those of one collection; none when not connected. */
export const useZoteroItems = (collection: string | null = null) =>
  useQuery({
    queryKey: zoteroKeys.items(collection),
    queryFn: async () =>
      unwrapResult(await commands.listLibrary({ search: null, collection })),
    placeholderData: keepPreviousData,
  })

export const useZoteroCollections = () =>
  useQuery({
    queryKey: zoteroKeys.collections,
    queryFn: async () => unwrapResult(await commands.listZoteroCollections()),
  })

export const useZoteroItem = (key: string | null) =>
  useQuery({
    queryKey: zoteroKeys.item(key),
    queryFn: async () => unwrapResult(await commands.getZoteroItem(key ?? '')),
    enabled: key !== null,
  })

// ---------------------------------------------------------------------------
// Connecting and syncing

const refetchLibrary = (client: QueryClient) =>
  Promise.all([
    client.invalidateQueries({ queryKey: paperKeys.all }),
    client.invalidateQueries({ queryKey: ['ideas'] }),
  ])

/** Reads the library; the first time, this connects it. */
export async function syncZotero(client: QueryClient) {
  const { syncing, startSync, endSync } = useLibraryStore.getState()
  if (syncing) return
  startSync()
  try {
    const before = unwrapResult(await commands.zoteroStatus())
    const status = unwrapResult(await commands.refreshZotero())
    // Before the outcome shows, so that the two never contradict each other.
    if (status.changes) await refetchLibrary(client)
    const cancelled = status.state === 'NotConnected' // disconnected meanwhile
    endSync(cancelled ? null : { status, first: before.readAt === null })
  } catch (error) {
    endSync(null)
    toast.error(errorText(error))
  }
}

export function useSyncZotero() {
  const client = useQueryClient()
  return () => void syncZotero(client)
}

/** Forgets the copy. Zotero and the papers in EnvForIO stay as they are. */
export function useDisconnectZotero() {
  const client = useQueryClient()
  return async () => {
    try {
      unwrapResult(await commands.disconnectZotero())
      useLibraryStore.getState().dismissOutcome()
      useLibraryStore.getState().setView({ kind: 'all' })
    } catch (error) {
      toast.error(errorText(error))
    }
    await refetchLibrary(client)
  }
}

// ---------------------------------------------------------------------------
// Papers

/** A paper of the library: a Zotero item, a paper in EnvForIO, or both. */
export interface LibraryRef {
  zoteroKey: string | null
  paperId: number | null
}

/** EnvForIO's own record of it, made now if there is none. */
export async function keepPaper(ref: LibraryRef): Promise<number> {
  if (ref.paperId !== null) return ref.paperId
  if (ref.zoteroKey === null) throw new Error('neither a paper nor an item')
  return unwrapResult(await commands.keepZoteroItem(ref.zoteroKey)).id
}

/** Gives a Zotero item a status or notes. */
export const useAnnotateItem = () =>
  useInvalidatingMutation(
    [paperKeys.all, ['ideas']],
    async (a: {
      key: string
      change: Partial<Pick<PaperUpdate, 'status' | 'notes'>>
    }) => {
      const paper = unwrapResult(await commands.keepZoteroItem(a.key))
      const { title, authors, year, venue, status, notes } = paper
      const update = { title, authors, year, venue, status, notes, ...a.change }
      return unwrapResult(await commands.updatePaper(paper.id, update))
    }
  )

/** Links papers to an idea, those already linked excepted: they have a
 *  relation and a note that a second link would replace. */
export const useLinkToIdea = () =>
  useInvalidatingMutation(
    [paperKeys.all, ['ideas']],
    async ({ ideaId, refs }: { ideaId: number; refs: LibraryRef[] }) => {
      const there = unwrapResult(await commands.listIdeaPapers(ideaId))
      const linked = new Set(there.map(p => p.paper.id))
      for (const ref of refs) {
        const id = await keepPaper(ref)
        if (linked.has(id)) continue
        // "Reference" says the least; it is changed in the idea.
        unwrapResult(await commands.linkPaper(ideaId, id, 'Reference', ''))
      }
    }
  )

/** Starts Zotero if it is closed. */
export async function openInZotero(key: string, target: ZoteroTarget) {
  const result = await commands.openInZotero(key, target)
  if (result.status === 'error') toast.error(errorText(result.error))
}

export async function copyLibraryBibtex(refs: LibraryRef[]) {
  const keys = refs.flatMap(r => r.zoteroKey ?? [])
  const own = refs.flatMap(r => (r.zoteroKey === null ? (r.paperId ?? []) : []))
  await writeText(unwrapResult(await commands.libraryBibtex(keys, own)))
}
