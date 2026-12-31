/**
 * Ideas (Seedbank): the only place the frontend calls the idea commands.
 * Every write refetches everything under ['ideas'] (list, counts, detail)
 * and under ['tasks']: an idea's todos are tasks, and linking an idea to a
 * project moves them; other windows hear about it too. What people type
 * (the idea itself, its notes, how problems were solved) is saved through
 * `saves.ts`, so it cannot be lost on the way.
 */
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import {
  commands,
  unwrapResult,
  type Idea,
  type IdeaFilter,
  type IdeaProblem,
  type IdeaUpdate,
  type Tag,
} from '@/lib/tauri-bindings'
import {
  forget,
  inLane,
  readEditable,
  saveEdit,
  tellFailed,
  type Editable,
} from './saves'
import { tellOtherWindows } from './tasks'

export const ideaKeys = {
  all: ['ideas'] as const,
  list: (filter: IdeaFilter) => ['ideas', 'list', filter] as const,
  one: (id: number) => ['ideas', 'one', id] as const,
  counts: ['ideas', 'counts'] as const,
  tags: ['ideas', 'tags'] as const,
  steps: (id: number) => ['ideas', 'steps', id] as const,
  links: (id: number) => ['ideas', 'links', id] as const,
  notes: (id: number) => ['ideas', 'notes', id] as const,
  problems: (id: number) => ['ideas', 'problems', id] as const,
}

const lane = (id: number) => `idea ${id}`

// ---------------------------------------------------------------------------
// What can be edited

const toUpdate = (idea: Idea): IdeaUpdate => ({
  title: idea.title,
  description: idea.description,
  status: idea.status,
  priority: idea.priority,
  isPinned: idea.isPinned,
  venue: idea.venue,
  deadline: idea.deadline,
  tagIds: idea.tags.map(tag => tag.id),
})

const editableIdea = (
  client: QueryClient,
  id: number
): Editable<Idea, Partial<IdeaUpdate>> => ({
  key: ideaKeys.one(id),
  lane: lane(id),
  read: async () => unwrapResult(await commands.getIdea(id)),
  write: async (change, now) =>
    unwrapResult(
      await commands.updateIdea(id, { ...toUpdate(now), ...change })
    ),
  apply: (idea, { tagIds, ...change }) => {
    const tags = client.getQueryData<Tag[]>(ideaKeys.tags)
    return {
      ...idea,
      ...change,
      tags: (tagIds && tags?.filter(t => tagIds.includes(t.id))) ?? idea.tags,
    }
  },
  field: change => Object.keys(change).join(),
})

const editableNotes = (id: number): Editable<string, string> => ({
  key: ideaKeys.notes(id),
  lane: lane(id),
  read: async () => unwrapResult(await commands.getIdeaNotes(id)),
  write: async notes => {
    unwrapResult(await commands.setIdeaNotes(id, notes))
    return notes
  },
  apply: (_, notes) => notes,
  field: () => '',
})

type ProblemChange = { id: number } & Partial<
  Pick<IdeaProblem, 'solution' | 'isSolved'>
>

const editableProblems = (
  ideaId: number
): Editable<IdeaProblem[], ProblemChange> => {
  const read = async () => unwrapResult(await commands.listIdeaProblems(ideaId))
  const apply = (problems: IdeaProblem[], change: ProblemChange) =>
    problems.map(p => (p.id === change.id ? { ...p, ...change } : p))
  return {
    key: ideaKeys.problems(ideaId),
    lane: lane(ideaId),
    read,
    write: async (change, now) => {
      const p = apply(now, change).find(p => p.id === change.id)
      // Deleted meanwhile: the empty text makes Rust answer "not found".
      unwrapResult(
        await commands.updateIdeaProblem(
          change.id,
          p?.solution ?? '',
          p?.isSolved ?? false
        )
      )
      return read()
    },
    apply,
    field: change => Object.keys(change).join() + change.id,
  }
}

// ---------------------------------------------------------------------------
// Reads

export const useIdeas = (filter: IdeaFilter) =>
  useQuery({
    queryKey: ideaKeys.list(filter),
    queryFn: async () => unwrapResult(await commands.listIdeas(filter)),
  })

export const useIdea = (id: number | null) =>
  useQuery({
    queryKey: ideaKeys.one(id ?? -1),
    queryFn: ({ client }) =>
      readEditable(client, editableIdea(client, id ?? -1)),
    enabled: id !== null,
  })

export const useIdeaCounts = () =>
  useQuery({
    queryKey: ideaKeys.counts,
    queryFn: async () => unwrapResult(await commands.getIdeaCounts()),
  })

export const useTags = () =>
  useQuery({
    queryKey: ideaKeys.tags,
    queryFn: async () => unwrapResult(await commands.listTags()),
  })

export const useIdeaSteps = (id: number) =>
  useQuery({
    queryKey: ideaKeys.steps(id),
    queryFn: async () => unwrapResult(await commands.listIdeaSteps(id)),
  })

export const useIdeaLinks = (id: number) =>
  useQuery({
    queryKey: ideaKeys.links(id),
    queryFn: async () => unwrapResult(await commands.listIdeaLinks(id)),
  })

// ---------------------------------------------------------------------------
// Writes

async function refetch(client: QueryClient) {
  await client.invalidateQueries({ queryKey: ideaKeys.all })
  await client.invalidateQueries({ queryKey: ['tasks'] })
  await tellOtherWindows()
}

/** A write whose caller says what went wrong. */
function useQuietIdeaMutation<Args, Out>(run: (args: Args) => Promise<Out>) {
  const client = useQueryClient()
  return useMutation({ mutationFn: run, onSettled: () => refetch(client) })
}

/** A write that says so when it fails, and offers to try again. */
function useIdeaMutation<Args, Out>(run: (args: Args) => Promise<Out>) {
  const client = useQueryClient()
  const options = {
    mutationFn: run,
    onSettled: () => refetch(client),
    // Not the hook's own `mutate`: the page may be gone by then.
    onError: (error: unknown, args: Args) =>
      tellFailed(
        error,
        () =>
          void client
            .getMutationCache()
            .build(client, options)
            .execute(args)
            .catch(() => undefined) // told by onError again
      ),
  }
  return useMutation(options)
}

export const useCreateIdea = () =>
  useIdeaMutation(async (title: string) =>
    unwrapResult(await commands.createIdea(title))
  )

/**
 * Saves some fields of an idea. A change that depends on what is there (a
 * toggle) is a function of the newest values, saved or not.
 */
export function useSaveIdea(id: number) {
  const client = useQueryClient()
  return (change: IdeaChange): Promise<boolean> => saveIdea(client, id, change)
}

type IdeaChange = Partial<IdeaUpdate> | ((now: Idea) => Partial<IdeaUpdate>)

/** The same outside of a component. */
export function saveIdea(
  client: QueryClient,
  id: number,
  change: IdeaChange
): Promise<boolean> {
  const item = editableIdea(client, id)
  const now = client.getQueryData<Idea>(item.key)
  if (typeof change === 'function') {
    if (!now) return Promise.resolve(false) // toggles sit on a shown idea
    change = change(now)
  }
  return saveEdit(client, item, change, () => void refetch(client))
}

export const useSetIdeaProject = () =>
  useQuietIdeaMutation(
    async ({ id, projectId }: { id: number; projectId: number | null }) =>
      unwrapResult(await commands.setIdeaProject(id, projectId))
  )

/** Waits for the idea's saves, so that Undo brings back all of its text. */
export function useDeleteIdea() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: number) =>
      inLane(client, lane(id), async () =>
        unwrapResult(await commands.deleteIdea(id))
      ),
    onSuccess: (_, id) =>
      forget(client, key => key[0] === 'ideas' && key[2] === id),
    // Not awaited: the page closes at once, not after the refetch.
    onSettled: () => void refetch(client),
  })
}

/** The new tag, or the one that has this name. */
export function useCreateTag() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ name, color }: { name: string; color: string }) =>
      unwrapResult(await commands.createTag(name, color)),
    // At once, as `apply` above finds an idea's tags there.
    onSuccess: tag =>
      client.setQueryData<Tag[]>(ideaKeys.tags, (tags = []) =>
        tags.some(t => t.id === tag.id) ? tags : [...tags, tag]
      ),
    // Not awaited: the next tag is being typed already.
    onSettled: () => void refetch(client),
  })
}

export const useAddIdeaStep = () =>
  useIdeaMutation(
    async ({ ideaId, title }: { ideaId: number; title: string }) =>
      unwrapResult(await commands.addIdeaStep(ideaId, title))
  )

/** The checklist offered to an idea that has none. */
export const useAddUsualSteps = () =>
  useIdeaMutation(
    async ({ ideaId, titles }: { ideaId: number; titles: string[] }) =>
      unwrapResult(await commands.addUsualIdeaSteps(ideaId, titles))
  )

export const useSetIdeaStepDone = () =>
  useIdeaMutation(async ({ id, done }: { id: number; done: boolean }) =>
    unwrapResult(await commands.setIdeaStepDone(id, done))
  )

export const useDeleteIdeaStep = () =>
  useQuietIdeaMutation(async (id: number) =>
    unwrapResult(await commands.deleteIdeaStep(id))
  )

export const useAddIdeaLink = () =>
  useQuietIdeaMutation(
    async ({
      ideaId,
      label,
      url,
    }: {
      ideaId: number
      label: string
      url: string
    }) => unwrapResult(await commands.addIdeaLink(ideaId, label, url))
  )

export const useDeleteIdeaLink = () =>
  useQuietIdeaMutation(async (id: number) =>
    unwrapResult(await commands.deleteIdeaLink(id))
  )

// ---------------------------------------------------------------------------
// Notes, todos, problems and the log inside an idea

export const useIdeaNotes = (id: number) =>
  useQuery({
    queryKey: ideaKeys.notes(id),
    queryFn: ({ client }) => readEditable(client, editableNotes(id)),
  })

export function useSaveIdeaNotes(id: number) {
  const client = useQueryClient()
  return (notes: string) =>
    saveEdit(client, editableNotes(id), notes, () => void refetch(client))
}

export const useIdeaTodos = (id: number) =>
  useQuery({
    queryKey: ['ideas', 'todos', id] as const,
    queryFn: async () => unwrapResult(await commands.listIdeaTodos(id)),
  })

export const useDeleteIdeaTodo = () =>
  useQuietIdeaMutation(async (id: number) =>
    unwrapResult(await commands.deleteIdeaTodo(id))
  )

export const useIdeaProblems = (id: number) =>
  useQuery({
    queryKey: ideaKeys.problems(id),
    queryFn: ({ client }) => readEditable(client, editableProblems(id)),
  })

export const useAddIdeaProblem = () =>
  useIdeaMutation(
    async ({ ideaId, problem }: { ideaId: number; problem: string }) =>
      unwrapResult(await commands.addIdeaProblem(ideaId, problem))
  )

export function useSaveIdeaProblem(ideaId: number) {
  const client = useQueryClient()
  return (change: ProblemChange) =>
    saveEdit(
      client,
      editableProblems(ideaId),
      change,
      () => void refetch(client)
    )
}

export const useDeleteIdeaProblem = () =>
  useQuietIdeaMutation(async (id: number) =>
    unwrapResult(await commands.deleteIdeaProblem(id))
  )

export const useIdeaLogs = (id: number) =>
  useQuery({
    queryKey: ['ideas', 'logs', id] as const,
    queryFn: async () => unwrapResult(await commands.listIdeaLogs(id)),
  })

export const useAddIdeaLog = () =>
  useIdeaMutation(async ({ ideaId, text }: { ideaId: number; text: string }) =>
    unwrapResult(await commands.addIdeaLog(ideaId, text))
  )

export const useDeleteIdeaLog = () =>
  useQuietIdeaMutation(async (id: number) =>
    unwrapResult(await commands.deleteIdeaLog(id))
  )
