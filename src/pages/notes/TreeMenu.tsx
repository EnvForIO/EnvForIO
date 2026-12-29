/** The right-click menu of a row in the notes tree, or of the space below. */
import { useTranslation } from 'react-i18next'
import {
  FolderPlusIcon,
  FolderSearchIcon,
  PencilIcon,
  SquarePenIcon,
  Trash2Icon,
  WaypointsIcon,
} from 'lucide-react'
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from '@/components/ui/context-menu'
import { folderOf } from '@/lib/note-path'
import { useNotesStore } from '@/store/notes-store'
import { openGraphAround } from './graph/graph-store'
import type { TreeRow } from './tree'
import type { TreeActions } from './useTreeActions'

export function TreeMenu({
  row,
  actions,
}: {
  row: TreeRow | null
  actions: TreeActions
}) {
  const { t } = useTranslation()
  const folder = row?.isFolder ? row.path : folderOf(row?.path ?? '')
  return (
    <ContextMenuContent
      // Else the focus goes back to the tree, away from the field for the
      // new name.
      onCloseAutoFocus={e => e.preventDefault()}
    >
      <ContextMenuItem onSelect={() => actions.newNote(folder)}>
        <SquarePenIcon />
        {t('notes.new')}
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => void actions.newFolder(folder)}>
        <FolderPlusIcon />
        {t('notes.newFolder')}
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => actions.reveal(row?.path ?? '')}>
        <FolderSearchIcon />
        {t('notes.reveal')}
      </ContextMenuItem>
      {row && !row.isFolder && (
        <ContextMenuItem onSelect={() => openGraphAround(row.path)}>
          <WaypointsIcon />
          {t('noteGraph.showIn')}
        </ContextMenuItem>
      )}
      {row && (
        <>
          <ContextMenuSeparator />
          <ContextMenuItem
            onSelect={() => useNotesStore.getState().setRenaming(row.path)}
          >
            <PencilIcon />
            {t('notes.rename')}
          </ContextMenuItem>
          <ContextMenuItem
            variant="destructive"
            onSelect={() => void actions.askToDelete(row)}
          >
            <Trash2Icon />
            {t('notes.delete')}
          </ContextMenuItem>
        </>
      )}
    </ContextMenuContent>
  )
}
