/**
 * The Library, a tab of Research: the user's Zotero library once connected,
 * until then the papers added by hand.
 */
import { useZoteroStatus } from '@/api/zotero'
import { OwnPapers } from './OwnPapers'
import { ZoteroLibrary } from './ZoteroLibrary'

export function PapersPage() {
  const { data: status, isPending } = useZoteroStatus()
  if (isPending) return null // a few milliseconds: no flash of the wrong page
  return status?.readAt ? <ZoteroLibrary status={status} /> : <OwnPapers />
}
