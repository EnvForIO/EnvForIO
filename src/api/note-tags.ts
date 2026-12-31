/**
 * The tags and properties in use in all notes, for what is offered while one
 * types. Read again after a note was saved.
 */
import { type QueryClient, queryOptions, useQuery } from '@tanstack/react-query'
import { commands } from '@/lib/tauri-bindings'
import { noteKeys } from './notes'

const tags = queryOptions({
  queryKey: [...noteKeys.written, 'tags'],
  queryFn: () => commands.listNoteTags(),
  staleTime: Infinity, // until Rust says that a note has changed
})

const properties = queryOptions({
  queryKey: [...noteKeys.written, 'properties'],
  queryFn: () => commands.listNoteProperties(),
  staleTime: Infinity,
})

export const useNoteTags = () => useQuery(tags)

export const tagsInUse = (queryClient: QueryClient) =>
  queryClient.fetchQuery(tags)

export const propertiesInUse = (queryClient: QueryClient) =>
  queryClient.fetchQuery(properties)
