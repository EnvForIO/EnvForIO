import { useLibraryStore } from '@/store/library-store'
import { useUIStore } from '@/store/ui-store'
import { paperIdOf } from './model'

/** Shows a paper in the Library, by its id in the Library's list. */
export function openInLibrary(id: string) {
  const paperId = paperIdOf(id)
  if (paperId === null) useLibraryStore.getState().openItem(id)
  else useUIStore.getState().openPaper(paperId)
}
