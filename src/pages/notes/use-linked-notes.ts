/** The notes that link to a note, and those that name it without a link. */
import { useState } from 'react'
import { useUnlinkedMentions } from '@/api/note-links'
import { useLinkingNotes } from '@/api/notes'

const STEP = 50 // sentences that are shown, and then more

/** `isInSight`: only then is every note looked through for the name. */
export function useLinkedNotes(path: string, isInSight: boolean) {
  const [wanted, setWanted] = useState({ path, most: STEP })
  const most = wanted.path === path ? wanted.most : STEP
  const { data: linking } = useLinkingNotes({ type: 'Note', path })
  const { data: unlinked } = useUnlinkedMentions(path, most, isInSight)
  return {
    linking: linking ?? [],
    unlinked: unlinked ?? { notes: [], hasMore: false },
    isEmpty: !linking?.length && !unlinked?.notes.length,
    showMore: () => setWanted({ path, most: most + STEP }),
  }
}
