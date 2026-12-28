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
  type LibraryBibtex,
  type PaperUpdate,
  type ReadingStatus,
  type ZoteroItemDetail,
  type ZoteroTarget,
} from '@/lib/tauri-bindings'
import { mapKey } from '@/api/library-map'
import { useLibraryStore } from '@/store/library-store'
import { useInvalidatingMutation } from './mutation'
import { errorText, lane, paperKeys, paperQuery, savePaper } from './papers'
import { inLane, tellFailed } from './saves'
import { useTaskMutation } from './tasks'

const zoteroKeys = {
  status: ['papers', 'zotero', 'status'] as const,
  items: (collection: string | null, includeBelow: boolean) =>
    ['papers', 'zotero', 'items', collection, includeBelow] as const,
  item: (key: string | null) => ['papers', 'zotero', 'item', key] as const,
  libraries: ['papers', 'zotero', 'libraries'] as const,
  collections: (includeBelow: boolean) =>
    ['papers', 'zotero', 'collections', includeBelow] as const,
}

/** Whether a library is connected, and when it was last read. */
export const useZoteroStatus = () =>
  useQuery({
    queryKey: zoteroKeys.status,
    queryFn: async () => unwrapResult(await commands.zoteroStatus()),
  })

/** Every item of every library, or those of one collection, with what is in
 *  the ones below it if asked for; none when not connected. */
export const useZoteroItems = (
  collection: string | null = null,
  includeBelow = false
) =>
  useQuery({
    queryKey: zoteroKeys.items(collection, includeBelow),
    queryFn: async () =>
      unwrapResult(
        await commands.listLibrary({ search: null, collection, includeBelow })
      ),
    placeholderData: keepPreviousData,
  })

/** My Library, then the groups. */
export const useZoteroLibraries = () =>
  useQuery({
    queryKey: zoteroKeys.libraries,
    queryFn: async () => unwrapResult(await commands.listZoteroLibraries()),
  })

export const useZoteroCollections = (includeBelow: boolean) =>
  useQuery({
    queryKey: zoteroKeys.collections(includeBelow),
    queryFn: async () =>
      unwrapResult(await commands.listZoteroCollections(includeBelow)),
    placeholderData: keepPreviousData,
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
    // A sync can find citations although nothing in the library changed.
    else await client.invalidateQueries({ queryKey: mapKey })
    const cancelled = status.state === 'NotConnected' // disconnected meanwhile
    await client.invalidateQueries({ queryKey: ['sentences'] })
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

/** Saves some fields of a paper. A Zotero item becomes a paper first. */
export function useSaveLibraryPaper({ paperId, zoteroKey }: LibraryRef) {
  const client = useQueryClient()
  const save = async (change: Partial<PaperUpdate>): Promise<boolean> => {
    if (paperId !== null) return savePaper(client, paperId, change)
    const itemKey = zoteroKeys.item(zoteroKey)
    let id: number
    try {
      id = await keepPaper({ paperId, zoteroKey })
    } catch (error) {
      const toastId = `${zoteroKey} ${Object.keys(change).join()}`
      tellFailed(error, () => void save(change), toastId)
      return false
    }
    const saved = await savePaper(client, id, change)
    // The page still shows the item: with its paper, what was typed does not
    // vanish until the refetch.
    const paper = await client.fetchQuery(paperQuery(id)).catch(() => null)
    client.setQueryData<ZoteroItemDetail>(
      itemKey,
      item => item && { ...item, paper }
    )
    return saved
  }
  return save
}

/** The papers by their id, and those that are only in Zotero by their key. */
const byId = (refs: LibraryRef[]) => ({
  ids: refs.flatMap(ref => ref.paperId ?? []),
  keys: refs.flatMap(ref =>
    ref.paperId === null ? (ref.zoteroKey ?? []) : []
  ),
})

/** One reading status, or none, for all of `refs`. */
export function useSetPapersStatus() {
  const client = useQueryClient()
  return useInvalidatingMutation(
    [paperKeys.all, ['ideas']],
    async (a: { refs: LibraryRef[]; status: ReadingStatus | null }) => {
      const { ids, keys } = byId(a.refs)
      // A save under way writes the status it read before: let it end first.
      await Promise.all(
        ids.map(id => inLane(client, lane(id), () => Promise.resolve()))
      )
      unwrapResult(await commands.setPapersStatus(keys, ids, a.status))
    }
  )
}

/** Adds "Read: <title>" to My Day for each, unless it is there already.
 *  Resolves to how many were added. */
export const useReadToday = () =>
  useTaskMutation(async (refs: LibraryRef[]) => {
    const { ids, keys } = byId(refs)
    return unwrapResult(await commands.readPapersToday(keys, ids))
  })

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

/** Copies what has details, if anything, and says what that was. */
export async function copyLibraryBibtex(
  refs: LibraryRef[]
): Promise<LibraryBibtex> {
  const keys = refs.flatMap(r => r.zoteroKey ?? [])
  const own = refs.flatMap(r => (r.zoteroKey === null ? (r.paperId ?? []) : []))
  const bibtex = unwrapResult(await commands.libraryBibtex(keys, own))
  if (bibtex.text !== '') await writeText(bibtex.text)
  return bibtex
}
