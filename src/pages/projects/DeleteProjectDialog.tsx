/**
 * "Delete <project>?" and what goes with it. Used by the project page's
 * delete button and the sidebar's right-click menu. Deleting the project
 * that is open goes back to My Day, so the main pane is never left blank. Undo
 * brings back all that went with it.
 */
import { useTranslation } from 'react-i18next'
import { useDeleteProject } from '@/api/projects'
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
import { useDeleteAndOfferUndo } from '@/hooks/use-undo-toast'
import type { Project } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'

interface Props {
  project: Project | null // null = closed
  onClose: () => void
}

export function DeleteProjectDialog({ project, onClose }: Props) {
  const { t } = useTranslation()
  const deleteProject = useDeleteProject()
  const offerUndo = useDeleteAndOfferUndo()

  const confirm = () => {
    if (!project) return
    offerUndo(
      project.name,
      deleteProject.mutateAsync(project.id).then(change => {
        const { selectedProjectId, selectView } = useUIStore.getState()
        if (selectedProjectId === project.id) selectView('MyDay')
        return change
      })
    )
  }

  return (
    <AlertDialog
      open={project !== null}
      onOpenChange={open => !open && onClose()}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t('projects.deleteTitle', { name: project?.name ?? '' })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t('projects.deleteDescription')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('projects.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            onClick={confirm}
            className="bg-danger text-white hover:bg-danger/90"
          >
            {t('projects.delete')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
