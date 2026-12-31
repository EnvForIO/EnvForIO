/**
 * Asked before a folder with anything in it goes to the recycle bin: it may
 * hold files the tree does not show.
 */
import { useTranslation } from 'react-i18next'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { noteName } from '@/lib/note-path'
import type { TreeActions } from './useTreeActions'
import { together } from '@/i18n/words'

export function DeleteFolderDialog({ actions }: { actions: TreeActions }) {
  const { t } = useTranslation()
  const folder = actions.folderToDelete
  return (
    <AlertDialog
      open={folder !== null}
      onOpenChange={open => !open && actions.keepFolder()}
    >
      {folder && (
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('notes.deleteFolder', { name: noteName(folder.path) })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {together(
                t('notes.deleteFolderNotes', { count: folder.notes }),
                folder.others > 0 &&
                  t('notes.deleteFolderOthers', { count: folder.others })
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('notes.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void actions.remove(folder.path)}>
              {t('notes.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      )}
    </AlertDialog>
  )
}
