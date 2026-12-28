/** The keys of the tree, the same as in VS Code and Explorer. */
import { folderOf } from '@/lib/note-path'
import { useNotesStore } from '@/store/notes-store'
import type { TreeRow } from './tree'
import type { TreeActions } from './useTreeActions'

export function useTreeKeys({
  rows,
  at,
  rowsInView,
  activate,
  actions,
}: {
  rows: TreeRow[]
  at: number // the current row, -1 for none
  rowsInView: number
  activate: (row: TreeRow) => void
  actions: TreeActions
}) {
  const openFolders = useNotesStore(state => state.openFolders)

  return (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return // typing a new name
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const { setCursor, setFolderOpen, setRenaming } = useNotesStore.getState()
    const row = rows[at]
    const isOpen = row !== undefined && openFolders.has(row.path)
    const go = (to: number) => {
      const next = rows[Math.max(0, Math.min(to, rows.length - 1))]
      if (next) setCursor(next.path)
    }
    const keys: Record<string, () => void> = {
      ArrowDown: () => go(at + 1),
      ArrowUp: () => go(at - 1),
      PageDown: () => go(at + rowsInView - 1),
      PageUp: () => go(at - rowsInView + 1),
      Home: () => go(0),
      End: () => go(rows.length - 1),
      ArrowRight: () => {
        if (row?.isFolder && !isOpen) setFolderOpen(row.path, true)
        else if (row?.isFolder) go(at + 1)
      },
      ArrowLeft: () => {
        if (row?.isFolder && isOpen) setFolderOpen(row.path, false)
        else if (row && row.depth > 0) setCursor(folderOf(row.path))
      },
      Enter: () => row && activate(row),
      F2: () => row && setRenaming(row.path),
      Delete: () => row && void actions.askToDelete(row),
    }
    const key = keys[e.key]
    if (!key) return
    e.preventDefault()
    key()
  }
}
