/**
 * Paper maps: the only place the frontend calls their commands. A map is
 * read from OpenAlex when it is opened for the first time or refreshed;
 * nothing here asks again by itself.
 */
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  commands,
  unwrapResult,
  type AppError,
  type PaperMapTarget,
} from '@/lib/tauri-bindings'

const mapKey = (target: PaperMapTarget) => ['paper-map', target] as const

// Kept maps open without a connection, so the browser's idea of being
// offline must not hold the command back. A failure waits for the user.
const ONCE = {
  networkMode: 'always',
  retry: false,
  refetchOnReconnect: false,
} as const

/** Null when OpenAlex does not know the paper by its ids. */
export const usePaperMap = (target: PaperMapTarget) =>
  useQuery({
    ...ONCE,
    queryKey: mapKey(target),
    queryFn: async () =>
      unwrapResult(await commands.getPaperMap(target, false)),
    placeholderData: keepPreviousData, // the last map stays until this is read
    gcTime: 0, // the database has it; so the user's own papers are marked anew
  })

export function useRefreshPaperMap(target: PaperMapTarget) {
  const queryClient = useQueryClient()
  return useMutation({
    networkMode: 'always',
    retry: false,
    mutationFn: async () =>
      unwrapResult(await commands.getPaperMap(target, true)),
    onSuccess: map => queryClient.setQueryData(mapKey(target), map),
  })
}

export const usePaperMatches = (title: string) =>
  useQuery({
    ...ONCE,
    queryKey: ['paper-matches', title] as const,
    queryFn: async () => unwrapResult(await commands.findPaperMatches(title)),
  })

/** The user says which paper it is; its map opens. */
export function useConfirmPaperMatch(target: PaperMapTarget) {
  const queryClient = useQueryClient()
  return useMutation({
    networkMode: 'always',
    retry: false,
    mutationFn: async (workId: string) =>
      unwrapResult(await commands.confirmPaperMatch(target, workId)),
    onSuccess: () => queryClient.resetQueries({ queryKey: mapKey(target) }),
  })
}

export const openInZotero = async (key: string) =>
  unwrapResult(await commands.openInZotero(key, 'Item'))

/** A failed command's error; anything else thrown counts as no connection. */
export const appError = (error: unknown): AppError =>
  error && typeof error === 'object' && 'type' in error
    ? (error as AppError)
    : { type: 'Network', message: String(error) }
