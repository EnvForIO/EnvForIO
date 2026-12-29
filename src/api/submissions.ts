/**
 * Submissions: the list, their history and the steps the user notes; the only
 * place the frontend calls these commands. What can be edited (facts, reviews,
 * points) is in `submission-edits.ts`. Every write refetches everything under
 * ['submissions'], and tasks and ideas too: the reply to the reviews is a
 * task, and an idea says where its paper is.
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
  type NewSubmission,
  type NextVenue,
  type Noted,
  type SubmissionDateInput,
} from '@/lib/tauri-bindings'
import { stored } from '@/lib/user-colors'
import { tellOtherWindows } from './tasks'

export const submissionKeys = {
  all: ['submissions'] as const,
  list: ['submissions', 'list'] as const,
  news: ['submissions', 'news'] as const,
  one: (id: number) => ['submissions', 'one', id] as const,
  events: (id: number) => ['submissions', 'events', id] as const,
  reviews: (id: number) => ['submissions', 'reviews', id] as const,
  guess: (venue: string) => ['submissions', 'guess', venue] as const,
}

// ---------------------------------------------------------------------------
// Reads

export const useSubmissions = () =>
  useQuery({
    queryKey: submissionKeys.list,
    queryFn: async () => unwrapResult(await commands.listSubmissions()),
  })

export const useSubmissionEvents = (id: number) =>
  useQuery({
    queryKey: submissionKeys.events(id),
    queryFn: async () => unwrapResult(await commands.listSubmissionEvents(id)),
  })

export const useSubmissionNews = () =>
  useQuery({
    queryKey: submissionKeys.news,
    queryFn: async () => unwrapResult(await commands.getSubmissionNews()),
  })

export const useVenueGuess = (venue: string) =>
  useQuery({
    queryKey: submissionKeys.guess(venue),
    queryFn: async () => unwrapResult(await commands.guessVenue(venue)),
    enabled: venue.trim() !== '',
  })

// ---------------------------------------------------------------------------
// Writes

export async function refetchSubmissions(client: QueryClient): Promise<void> {
  tellOtherWindows()
  await Promise.all(
    ['submissions', 'tasks', 'ideas'].map(key =>
      client.invalidateQueries({ queryKey: [key] })
    )
  )
}

/** A write that refetches whatever became of it. */
function useWrite<In, Out>(write: (input: In) => Promise<Out>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: write,
    onSettled: () => refetchSubmissions(client),
  })
}

export const useAddSubmission = () =>
  useWrite(async (sent: NewSubmission) =>
    unwrapResult(await commands.addSubmission(sent))
  )

/** Gives the submission as it is then, and the change's id for Undo.
 *  `withDate`: a date of the user's own that the step sends, saved with it. */
export const useNoteSubmission = () =>
  useWrite(
    async ({
      id,
      noted,
      withDate,
    }: {
      id: number
      noted: Noted
      withDate?: { dateId: number | null; date: SubmissionDateInput }
    }) =>
      unwrapResult(
        withDate
          ? await commands.sendSubmissionDate(
              id,
              withDate.dateId,
              withDate.date,
              noted
            )
          : await commands.noteSubmission(id, noted)
      )
  )

/** Where a paper that was turned down goes next. */
export const usePlanNextVenue = () =>
  useWrite(async ({ id, next }: { id: number; next: NextVenue }) => {
    const input = { ...next.input, color: stored(next.input.color) }
    return unwrapResult(await commands.planNextVenue(id, { ...next, input }))
  })

/** Asked for each idea of a project; without an idea, for the project. */
export const useDeclineSubmission = () =>
  useWrite(
    async ({
      projectId,
      ideaId,
    }: {
      projectId: number
      ideaId: number | null
    }) => unwrapResult(await commands.declineSubmission(projectId, ideaId))
  )

// ---------------------------------------------------------------------------
// Dates of the user's own

/** A new one, or the one with `id` as it is now. */
export const useSaveSubmissionDate = () =>
  useWrite(
    async ({
      submissionId,
      id,
      date,
    }: {
      submissionId: number
      id: number | null
      date: SubmissionDateInput
    }) =>
      unwrapResult(
        id === null
          ? await commands.addSubmissionDate(submissionId, date)
          : await commands.changeSubmissionDate(id, date)
      )
  )

/** Gives the change's id for Undo. */
export const useDeleteSubmissionDate = () =>
  useWrite(async (id: number) =>
    unwrapResult(await commands.deleteSubmissionDate(id))
  )

/** The day of a step that is noted already, and what the venue decided. */
export const useChangeSubmissionEvent = () =>
  useWrite(
    async ({
      id,
      date,
      decision,
      dueAt,
    }: {
      id: number
      date: string
      decision: string
      dueAt: number | null // of what the step asked for
    }) =>
      unwrapResult(
        await commands.changeSubmissionEvent(id, date, decision, dueAt)
      )
  )

/** Takes a step back that was noted by mistake; the paper is then where the
 *  other steps leave it. Gives the change's id for Undo. */
export const useDeleteSubmissionEvent = () =>
  useWrite(async (id: number) =>
    unwrapResult(await commands.deleteSubmissionEvent(id))
  )
