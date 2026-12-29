/** The title of a submission, which can be edited, and what else can be done. */
import { useTranslation } from 'react-i18next'
import { EllipsisIcon } from 'lucide-react'
import { PAGE_TEXT } from '@/components/quiet-control'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useDeleteAndOfferUndo } from '@/hooks/use-undo-toast'
import type { Submission } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/store/ui-store'
import { useDeleteSubmission, type SaveFact } from '@/api/submission-edits'
import { ActionMenu } from '../list/ActionMenu'
import { webAddress } from '../list/open-site'
import { useActions, type Action } from '../list/use-actions'
import { SavedText } from './SavedText'
import { dropUnsaved, unsavedOf } from './unsaved'

export function Head({
  submission: s,
  onSave,
}: {
  submission: Submission
  onSave: SaveFact
}) {
  const { t } = useTranslation()
  const remove = useDeleteSubmission()
  const offerUndo = useDeleteAndOfferUndo()
  const deletePaper = () =>
    offerUndo(
      s.title,
      remove.mutateAsync(s.id).then(change => {
        unsavedOf(s.id).forEach(({ point }) => dropUnsaved(point))
        const { submissionId, openSubmission } = useUIStore.getState()
        if (submissionId === s.id) openSubmission(null)
        return change
      })
    )
  // As in the list, but for what makes no sense here.
  const { menu: all } = useActions(s, 'page')
  const isHere = ({ id }: Action) =>
    id !== 'open' && (id !== 'site' || webAddress(s.site) !== null)
  const menu = all
    .map(part =>
      part.filter(isHere).map(action =>
        action.isDelete
          ? {
              ...action,
              label: t('submissions.paper.delete'),
              run: deletePaper,
            }
          : action
      )
    )
    .filter(part => part.length > 0)

  return (
    <div className="mb-1 flex items-start gap-1">
      <SavedText
        isLine
        saved={s.title}
        // Left empty, the last title comes back.
        onSave={async text =>
          text.trim() === '' ? true : onSave({ title: text })
        }
        aria-label={t('submissions.paper.title')}
        className={cn(PAGE_TEXT, 'type-item min-h-8 min-w-0 flex-1 py-0')}
      />
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            size="icon-sm"
            variant="ghost"
            className="-me-2"
            aria-label={t('submissions.paper.more')}
            title={t('submissions.paper.more')}
          >
            <EllipsisIcon className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <ActionMenu menu={menu} />
      </DropdownMenu>
    </div>
  )
}
