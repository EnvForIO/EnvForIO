/**
 * What can be done to a row of the notes tree, for its menu, its keys and
 * dragging alike. The open note is followed when it, or its folder, moves.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  countNoteFolder,
  createNoteFolder,
  deleteNote,
  moveEditor,
  moveNote,
  renameNote,
  revealNote,
  startNote,
} from '@/api/notes'
import { errorText } from '@/api/papers'
import { followInHistory } from '@/lib/history/history'
import { folderOf, isWithin, movedPath, noteName } from '@/lib/note-path'
import type { FolderCount } from '@/lib/tauri-bindings'
import { useNotesStore } from '@/store/notes-store'
import { useUIStore } from '@/store/ui-store'
import { useGraphStore } from './graph/graph-store'
import type { TreeRow } from './tree'

interface FolderToDelete extends FolderCount {
  path: string
}

export function followMove(from: string, to: string): void {
  useNotesStore.getState().follow(from, to)
  useGraphStore.getState().follow(from, to)
  followInHistory(from, to)
  const { notePath, setNotePath } = useUIStore.getState()
  if (!notePath) return
  moveEditor(notePath, movedPath(notePath, from, to))
  setNotePath(movedPath(notePath, from, to))
}

const tell = (error: unknown) => toast.error(errorText(error))

export function useTreeActions() {
  const { t } = useTranslation()
  // A folder is asked about first: it may hold files the tree does not show.
  const [folderToDelete, setFolderToDelete] = useState<FolderToDelete | null>(
    null
  )

  const remove = async (path: string) => {
    setFolderToDelete(null)
    try {
      await deleteNote(path)
      const { notePath, setNotePath } = useUIStore.getState()
      if (notePath && isWithin(notePath, path)) setNotePath(null)
      toast(t('notes.deleted', { name: noteName(path) }))
    } catch (error) {
      tell(error)
    }
  }

  return {
    folderToDelete,
    keepFolder: () => setFolderToDelete(null),
    remove,

    askToDelete: async (row: TreeRow) => {
      if (!row.isFolder) return remove(row.path)
      try {
        const count = await countNoteFolder(row.path)
        if (count.notes + count.others === 0) return await remove(row.path)
        setFolderToDelete({ path: row.path, ...count })
      } catch (error) {
        tell(error)
      }
    },

    newNote: (folder: string) => void startNote(folder),

    newFolder: async (parent: string) => {
      try {
        const path = await createNoteFolder(parent)
        const { setFolderOpen, setCursor, setRenaming } =
          useNotesStore.getState()
        if (parent !== '') setFolderOpen(parent, true)
        setCursor(path)
        setRenaming(path)
      } catch (error) {
        tell(error)
      }
    },

    rename: async (path: string, name: string) => {
      useNotesStore.getState().setRenaming(null)
      if (name.trim() === '' || name.trim() === noteName(path)) return
      try {
        followMove(path, await renameNote(path, name))
      } catch (error) {
        tell(error)
      }
    },

    move: async (path: string, folder: string) => {
      if (
        folderOf(path) === folder ||
        (folder !== '' && isWithin(folder, path))
      )
        return
      try {
        followMove(path, await moveNote(path, folder))
        if (folder !== '') useNotesStore.getState().setFolderOpen(folder, true)
      } catch (error) {
        tell(error)
      }
    },

    reveal: (path: string) => void revealNote(path).catch(tell),
  }
}

export type TreeActions = ReturnType<typeof useTreeActions>
