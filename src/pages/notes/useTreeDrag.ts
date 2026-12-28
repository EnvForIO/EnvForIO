/** Dragging a note or folder of the tree into another folder, or the top. */
import { useState } from 'react'
import { folderOf } from '@/lib/note-path'
import type { TreeRow } from './tree'
import type { TreeActions } from './useTreeActions'

const DRAGGED = 'application/x-envforio-note'

export function useTreeDrag(
  rowUnder: (e: React.MouseEvent) => TreeRow | null,
  actions: TreeActions
) {
  const [dropFolder, setDropFolder] = useState<string | null>(null) // '' = top

  // Dropped on a note, it goes beside that note.
  const folderUnder = (e: React.MouseEvent): string => {
    const row = rowUnder(e)
    if (!row) return ''
    return row.isFolder ? row.path : folderOf(row.path)
  }
  const handlers = {
    onDragStart: (e: React.DragEvent) => {
      const row = rowUnder(e)
      if (!row) return
      e.dataTransfer.setData(DRAGGED, row.path)
      e.dataTransfer.effectAllowed = 'move'
    },
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes(DRAGGED)) return
      e.preventDefault()
      setDropFolder(folderUnder(e))
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null))
        setDropFolder(null)
    },
    onDragEnd: () => setDropFolder(null),
    onDrop: (e: React.DragEvent) => {
      const path = e.dataTransfer.getData(DRAGGED)
      if (path === '') return
      e.preventDefault()
      setDropFolder(null)
      void actions.move(path, folderUnder(e))
    },
  }
  return { dropFolder, handlers }
}
