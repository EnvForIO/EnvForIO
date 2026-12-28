/**
 * The note and the paper's reading notes written in last before today's work,
 * without what was opened today already: then the user is back there.
 */
import { useLastNote } from '@/api/notes'
import { useLastPaper } from '@/api/papers'
import { useHistoryStore } from '@/lib/history/history'
import { noteName } from '@/lib/note-path'
import { useUIStore } from '@/store/ui-store'

export interface Stopped {
  kind: 'note' | 'paper'
  /** What it is called among the things opened last (`history/recent.ts`). */
  ids: (string | null)[]
  title: string
  words: string
  at: number
  open: () => void
}

/** `began`: when today's work did, Unix ms. */
export function useWhereStopped(began: number | undefined): Stopped[] {
  const { data: note } = useLastNote()
  const { data: paper } = useLastPaper()
  const recent = useHistoryStore(state => state.recent)
  if (began === undefined) return []

  const all: (Stopped | null | undefined)[] = [
    note && {
      kind: 'note',
      ids: [note.path],
      title: noteName(note.path),
      words: note.words,
      at: note.at,
      open: () =>
        useUIStore.getState().openNote(note.path, { after: note.mark }),
    },
    paper && {
      kind: 'paper',
      ids: [paper.zoteroKey, `paper-${paper.id}`],
      title: paper.title,
      words: paper.words,
      at: paper.at,
      open: () => useUIStore.getState().openPaper(paper.id, paper.mark),
    },
  ]
  return all
    .filter(one => !!one)
    .filter(
      ({ kind, ids }) =>
        !recent.some(
          ({ thing, since }) =>
            since >= began &&
            thing.kind === kind &&
            ids.includes(String(thing.id))
        )
    )
}
