/**
 * Citing papers in notes: the only place the frontend calls the citation
 * commands. The keys are under ['papers'], so a sync or a corrected title
 * shows in an open note, too.
 */
import { queryOptions, type QueryClient } from '@tanstack/react-query'
import {
  commands,
  unwrapResult,
  type Citation,
  type CitationHits,
} from '@/lib/tauri-bindings'

const citationKeys = {
  all: ['papers', 'citations'] as const,
  of: (keys: readonly string[]) => ['papers', 'citations', 'of', keys] as const,
  search: (search: string, used: readonly string[]) =>
    ['papers', 'citations', 'search', search, used] as const,
}

/** The papers of the keys in a note, by key. Writes nothing. */
export const citationsQuery = (keys: readonly string[]) =>
  queryOptions({
    queryKey: citationKeys.of(keys),
    queryFn: async (): Promise<ReadonlyMap<string, Citation>> => {
      const all = unwrapResult(await commands.getCitations([...keys]))
      return new Map(all.map(citation => [citation.key, citation]))
    },
    enabled: keys.length > 0,
    structuralSharing: false, // a Map
  })

/** The papers with every word of `search`; without one, those of `used` first. */
export const suggestCitations = async (
  search: string,
  used: readonly string[]
): Promise<CitationHits> =>
  unwrapResult(await commands.suggestCitations(search, [...used]))

export const citationSearch = (search: string) =>
  queryOptions({
    queryKey: citationKeys.search(search, []),
    queryFn: () => suggestCitations(search, []),
    gcTime: 10_000, // one entry per letter typed
  })

/** These keys were written into a note: they are their papers' from now on. */
export const keepCitationKeys = async (keys: readonly string[]) =>
  unwrapResult(await commands.keepCitationKeys([...keys]))

/** The person picked the paper with this `reference` for this key. */
export async function citePaper(
  client: QueryClient,
  key: string,
  reference: string
): Promise<void> {
  unwrapResult(await commands.citePaper(key, reference))
  await client.invalidateQueries({ queryKey: citationKeys.all })
}
