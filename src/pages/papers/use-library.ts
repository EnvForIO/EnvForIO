/**
 * Everything in the Library, from Zotero and EnvForIO, as one list. A paper in
 * several libraries is in it once for each, see `isCopy`.
 */
import { NO_PAPER_FILTER, usePapers } from '@/api/papers'
import { useZoteroItems } from '@/api/zotero'
import { libraryRows } from './library'

export function useLibrary() {
  const { data: items } = useZoteroItems()
  const { data: papers } = usePapers(NO_PAPER_FILTER)
  return {
    rows: items && papers ? libraryRows(items, papers) : [],
    isLoading: !items || !papers,
  }
}
