/**
 * The keys that act on what is selected in the Library's list: N notes, S the
 * next status, I link to an idea, B copy BibTeX. Tooltips and the "..." menu
 * name them.
 */
import { toast } from 'sonner'
import { errorText } from '@/api/papers'
import { useSetPapersStatus, useZoteroStatus } from '@/api/zotero'
import type { ReadingStatus } from '@/lib/tauri-bindings'
import { useLibraryStore } from '@/store/library-store'
import { copyBibtex } from './copy-bibtex'
import { READING_STATUSES } from './format'
import type { LibraryRow } from './library'

export const NOTES_ID = 'paper-notes'
export const LIST_ID = 'library-list'

/** Without Zotero the list is another one, which has no keys. */
export const useHasKeys = () => useZoteroStatus().data?.readAt != null

/** None, To read, Reading, Read, and round again without None. */
export function nextStatus(status: ReadingStatus | null): ReadingStatus {
  const at = status === null ? -1 : READING_STATUSES.indexOf(status)
  return READING_STATUSES[(at + 1) % READING_STATUSES.length] ?? 'ToRead'
}

/** At the end of the notes, once the editor is there. */
function focusNotes(tries = 60): void {
  const text = document.querySelector<HTMLElement>(`#${NOTES_ID} .cm-content`)
  if (text?.checkVisibility()) {
    text.focus()
    const selection = getSelection()
    selection?.selectAllChildren(text)
    selection?.collapseToEnd()
  } else if (tries > 0) requestAnimationFrame(() => focusNotes(tries - 1))
}

export const focusList = () => document.getElementById(LIST_ID)?.focus()

/** Handles a key pressed in the list; false when it means nothing here. */
export function usePaperKeys(
  rows: LibraryRow[],
  showPaper: () => void // instead of the map
) {
  const setStatus = useSetPapersStatus()
  return (key: string): boolean => {
    const first = rows[0]
    if (!first) return false
    if (key === 's') {
      const status = nextStatus(first.paper?.status ?? null)
      setStatus.mutate(
        { refs: rows, status },
        { onError: error => toast.error(errorText(error)) }
      )
    } else if (key === 'i') {
      showPaper()
      useLibraryStore.getState().setLinking(true)
    } else if (key === 'b') void copyBibtex(rows)
    else if (key === 'n' && rows.length === 1) {
      showPaper()
      focusNotes()
    } else return false
    return true
  }
}
