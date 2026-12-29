import { openInLibrary } from '@/pages/papers/map/open-in-library'
import { openTarget } from '../follow-link'
import type { Thing } from './model'

/** On its own page. NOTE: makes a note that is not written yet. */
export function openThing({ target }: Thing): void {
  // Shown in the Library: only looking keeps nothing of Zotero in EnvForIO.
  if (target.type === 'ZoteroItem') openInLibrary(target.key)
  else void openTarget(target)
}
