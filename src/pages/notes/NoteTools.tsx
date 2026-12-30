/** The "..." of a note: what is done with the file, not with the text. */
import { useTranslation } from 'react-i18next'
import {
  EllipsisIcon,
  FolderSearchIcon,
  HistoryIcon,
  PencilIcon,
  WaypointsIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { revealNote } from '@/api/notes'
import { errorText } from '@/api/papers'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { openGraphAround } from './graph/graph-store'

export function NoteTools({
  path,
  onRename,
  onHistory,
}: {
  path: string
  onRename: () => void
  onHistory: () => void
}) {
  const { t } = useTranslation()
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          size="icon-sm"
          variant="ghost"
          className="text-muted-foreground"
          aria-label={t('notes.more')}
          title={t('notes.more')}
        >
          <EllipsisIcon className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          // After the menu has given the focus back.
          onSelect={() => setTimeout(onRename)}
        >
          <PencilIcon />
          {t('notes.rename')}
          <DropdownMenuShortcut>F2</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onHistory}>
          <HistoryIcon />
          {t('notes.history')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => openGraphAround(path)}>
          <WaypointsIcon />
          {t('noteGraph.showIn')}
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() =>
            void revealNote(path).catch((error: unknown) =>
              toast.error(errorText(error))
            )
          }
        >
          <FolderSearchIcon />
          {t('notes.reveal')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
