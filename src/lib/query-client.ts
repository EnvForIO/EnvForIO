import { QueryClient } from '@tanstack/react-query'
import { isNotFound } from '@/api/error-text'

// Read again 1 time after a failure, unless the row is gone: a second try only
// keeps whoever waits for the refetch waiting.
const retry = (failures: number, error: unknown) =>
  failures < 1 && !isNotFound(error)

// Everything asked for is on this computer. By default nothing is read or saved
// while there is no network: pages stay empty, and a task typed is lost.
const networkMode = 'always'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Don't refetch on window focus in desktop app
      refetchOnWindowFocus: false,
      retry,
      networkMode,
      // Cache data for 5 minutes
      staleTime: 1000 * 60 * 5,
      // Keep data in cache for 10 minutes
      gcTime: 1000 * 60 * 10,
    },
    mutations: {
      // Never again by itself: a second Undo takes back an older change, and a
      // second "add" may add twice.
      retry: false,
      networkMode,
    },
  },
})

// Ask again whenever a page of these opens, and show the cached answer until
// then. A refetch marks only what is on screen; one still under way for a page
// just left can land afterwards and make an old list count as fresh (a paper
// brought back by Undo was missing from the Library). A submission also has
// the name of its idea and its points as tasks, which change elsewhere.
for (const queryKey of [['ideas'], ['papers'], ['submissions']]) {
  queryClient.setQueryDefaults(queryKey, { refetchOnMount: 'always' })
}
