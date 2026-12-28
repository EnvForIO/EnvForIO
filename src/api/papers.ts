/**
 * The paper library (Seedbank): the only place the frontend calls the paper
 * commands. Every write refetches everything under ['papers'] and ['ideas'],
 * since ideas show their attached papers. What people type (the paper, its
 * notes, why an idea uses it) is saved through `saves.ts`.
 */
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import {
  commands,
  unwrapResult,
  type IdeaPaper,
  type Paper,
  type PaperFilter,
  type PaperRelation,
  type PaperUpdate,
} from '@/lib/tauri-bindings'
import { useInvalidatingMutation } from './mutation'
import { forget, inLane, readEditable, saveEdit, type Editable } from './saves'

export { errorText } from './error-text'

export const paperKeys = {
  all: ['papers'] as const,
  list: (filter: PaperFilter) => ['papers', 'list', filter] as const,
  one: (id: number) => ['papers', 'one', id] as const,
  counts: ['papers', 'counts'] as const,
  ideas: (id: number) => ['papers', 'ideas', id] as const,
  last: ['papers', 'last'] as const,
}

export const NO_PAPER_FILTER: PaperFilter = { status: null, search: null }

export const lane = (id: number) => `paper ${id}`

// ---------------------------------------------------------------------------
// What can be edited

const toUpdate = (paper: Paper): PaperUpdate => ({
  title: paper.title,
  authors: paper.authors,
  year: paper.year,
  venue: paper.venue,
  status: paper.status,
  notes: paper.notes,
})

/** Of a paper in Zotero these are Zotero's: an edit from before a sync matched
 *  it, still waiting or tried again, must not be saved over them. */
function allowed(
  paper: Paper,
  change: Partial<PaperUpdate>
): Partial<PaperUpdate> {
  if (paper.zoteroKey === null) return change
  const { status, notes } = change
  return {
    ...(status !== undefined && { status }),
    ...(notes !== undefined && { notes }),
  }
}

const editablePaper = (id: number): Editable<Paper, Partial<PaperUpdate>> => ({
  key: paperKeys.one(id),
  lane: lane(id),
  read: async () => unwrapResult(await commands.getPaper(id)),
  write: async (change, now) => {
    const own = allowed(now, change)
    if (Object.keys(own).length === 0) return now
    return unwrapResult(
      await commands.updatePaper(id, { ...toUpdate(now), ...own })
    )
  },
  apply: (paper, change) => ({ ...paper, ...allowed(paper, change) }),
  field: change => Object.keys(change).join(),
})

type AttachedChange = { paperId: number } & Partial<
  Pick<IdeaPaper, 'relation' | 'note'>
>

/** The papers attached to an idea: how each relates to it, and why. */
const editableAttached = (
  ideaId: number
): Editable<IdeaPaper[], AttachedChange> => {
  const read = async () => unwrapResult(await commands.listIdeaPapers(ideaId))
  const apply = (all: IdeaPaper[], { paperId, ...change }: AttachedChange) =>
    all.map(a => (a.paper.id === paperId ? { ...a, ...change } : a))
  return {
    key: ['ideas', 'papers', ideaId],
    lane: `idea ${ideaId}`,
    read,
    write: async (change, now) => {
      const a = apply(now, change).find(a => a.paper.id === change.paperId)
      // Detached meanwhile: linking would attach it again.
      if (!a) throw { type: 'NotFound', what: 'paper', id: change.paperId }
      unwrapResult(
        await commands.linkPaper(ideaId, change.paperId, a.relation, a.note)
      )
      return read()
    },
    apply,
    field: change => Object.keys(change).join() + change.paperId,
  }
}

// ---------------------------------------------------------------------------
// Reads

export const usePapers = (filter: PaperFilter) =>
  useQuery({
    queryKey: paperKeys.list(filter),
    queryFn: async () => unwrapResult(await commands.listPapers(filter)),
  })

export const paperQuery = (id: number) =>
  queryOptions({
    queryKey: paperKeys.one(id),
    queryFn: ({ client }) => readEditable(client, editablePaper(id)),
  })

/** `id` is null for a Zotero item that is no paper here yet. */
export const usePaper = (id: number | null) =>
  useQuery({ ...paperQuery(id ?? 0), enabled: id !== null })

/** The paper whose notes were left last before today's work. */
export const useLastPaper = () =>
  useQuery({
    queryKey: paperKeys.last,
    queryFn: async () => unwrapResult(await commands.getLastPaper()),
    staleTime: 0, // the day goes on
  })

export const usePaperCounts = () =>
  useQuery({
    queryKey: paperKeys.counts,
    queryFn: async () => unwrapResult(await commands.getPaperCounts()),
  })

export const usePaperIdeas = (paperId: number) =>
  useQuery({
    queryKey: paperKeys.ideas(paperId),
    queryFn: async () => unwrapResult(await commands.listPaperIdeas(paperId)),
  })

export const useIdeaPapers = (ideaId: number) =>
  useQuery({
    queryKey: ['ideas', 'papers', ideaId] as const,
    queryFn: ({ client }) => readEditable(client, editableAttached(ideaId)),
  })

// ---------------------------------------------------------------------------
// Writes

/** A DOI or arXiv id/link (looked up online), or a plain title. */
export const useAddPaper = () =>
  useInvalidatingMutation([paperKeys.all, ['ideas']], async (input: string) =>
    unwrapResult(await commands.addPaper(input))
  )

const refetch = (client: QueryClient) => {
  void client.invalidateQueries({ queryKey: paperKeys.all })
  void client.invalidateQueries({ queryKey: ['ideas'] })
}

/** Saves some fields of a paper. Pages use `useSaveLibraryPaper`. */
export const savePaper = (
  client: QueryClient,
  id: number,
  change: Partial<PaperUpdate>
) => saveEdit(client, editablePaper(id), change, () => refetch(client))

/** Saves how a paper relates to an idea, or why it matters. */
export function useSaveAttached(ideaId: number) {
  const client = useQueryClient()
  return (change: AttachedChange) =>
    saveEdit(client, editableAttached(ideaId), change, () => refetch(client))
}

/** Waits for the paper's saves, so that Undo brings back all of its text. */
export function useDeletePaper() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: number) =>
      inLane(client, lane(id), async () =>
        unwrapResult(await commands.deletePaper(id))
      ),
    onSuccess: (_, id) =>
      forget(client, key => key[0] === 'papers' && key[2] === id),
    // Not awaited: the page closes at once, not after the refetch.
    onSettled: () => refetch(client),
  })
}

export const useLinkPaper = () =>
  useInvalidatingMutation(
    [paperKeys.all, ['ideas']],
    async (a: {
      ideaId: number
      paperId: number
      relation: PaperRelation
      note: string
    }) =>
      unwrapResult(
        await commands.linkPaper(a.ideaId, a.paperId, a.relation, a.note)
      )
  )

export const useUnlinkPaper = () =>
  useInvalidatingMutation(
    [paperKeys.all, ['ideas']],
    async ({ ideaId, paperId }: { ideaId: number; paperId: number }) =>
      unwrapResult(await commands.unlinkPaper(ideaId, paperId))
  )
