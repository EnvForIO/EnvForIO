/** The "..." of a note: what is done with the file, not with the text. */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  EllipsisIcon,
  FileCodeIcon,
  FileDownIcon,
  FolderSearchIcon,
  HistoryIcon,
  ListPlusIcon,
  PencilIcon,
  QuoteIcon,
  SigmaIcon,
  TypeIcon,
  WaypointsIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { editorAt, revealNote } from '@/api/notes'
import { errorText } from '@/api/papers'
import { LookPopover } from '@/components/note-look/LookPopover'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { formatShortcutForDisplay } from '@/lib/shortcut'
import { useNotesStore } from '@/store/notes-store'
import { openGraphAround } from './graph/graph-store'

/** Asks the editor each time the menu opens: it is not told of changes. */
function PropertyItems({ path }: { path: string }) {
  const { t } = useTranslation()
  const properties = editorAt(path)?.properties
  const shown = properties?.shown() ?? null
  if (!properties) return null
  return (
    <>
      <DropdownMenuItem onSelect={() => setTimeout(() => properties.add())}>
        <ListPlusIcon />
        {t('properties.add')}
      </DropdownMenuItem>
      {shown !== null && (
        <DropdownMenuItem
          onSelect={() =>
            setTimeout(() => properties.showText(shown === 'rows'))
          }
        >
          <FileCodeIcon />
          {t(shown === 'rows' ? 'properties.asText' : 'properties.showRows')}
        </DropdownMenuItem>
      )}
    </>
  )
}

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
  const [isLooking, setIsLooking] = useState(false)
  const menu = (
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
          onSelect={() => setTimeout(() => editorAt(path)?.cite())}
        >
          <QuoteIcon />
          {t('cite.citePaper')}
          <DropdownMenuShortcut>@</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => setTimeout(() => editorAt(path)?.addEquation())}
        >
          <SigmaIcon />
          {t('cite.addEquation')}
        </DropdownMenuItem>
        <PropertyItems path={path} />
        <DropdownMenuSeparator />
        <DropdownMenuItem
          // After the menu has given the focus back.
          onSelect={() => setTimeout(onRename)}
        >
          <PencilIcon />
          {t('notes.rename')}
          <DropdownMenuShortcut>F2</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() =>
            setTimeout(() => useNotesStore.getState().setExportOf(path))
          }
        >
          <FileDownIcon />
          {t('noteExport.menu')}
          <DropdownMenuShortcut>
            {formatShortcutForDisplay('CmdOrCtrl+Shift+E')}
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onHistory}>
          <HistoryIcon />
          {t('notes.history')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setTimeout(() => setIsLooking(true))}>
          <TypeIcon />
          {t('look.textMenu')}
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
  return (
    <LookPopover isOpen={isLooking} onClose={() => setIsLooking(false)}>
      {menu}
    </LookPopover>
  )
}
