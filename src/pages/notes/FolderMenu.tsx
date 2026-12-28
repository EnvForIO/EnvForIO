/** The notes folder's name: its menu goes to today's note and other folders. */
import { useTranslation } from 'react-i18next'
import {
  CalendarDaysIcon,
  ChevronDownIcon,
  FolderIcon,
  FolderOpenIcon,
  FolderPlusIcon,
  FolderSearchIcon,
} from 'lucide-react'
import { openDailyNote, useNotesState } from '@/api/notes'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { formatShortcutForDisplay } from '@/lib/shortcut'
import { chooseFolder, switchFolder } from './folders'
import type { TreeActions } from './useTreeActions'

export function FolderMenu({ actions }: { actions: TreeActions }) {
  const { t } = useTranslation()
  const { data: state } = useNotesState()
  if (!state?.folder) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        title={state.folder.path}
        className="flex h-8 min-w-0 flex-1 items-center gap-1 rounded-md px-2 hover:bg-foreground/[0.04] data-[state=open]:bg-foreground/[0.04]"
      >
        <h1 className="truncate text-sm font-semibold">{state.folder.name}</h1>
        <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuItem onSelect={() => void openDailyNote()}>
          <CalendarDaysIcon />
          {t('notes.today')}
          <DropdownMenuShortcut>
            {formatShortcutForDisplay('CmdOrCtrl+J')}
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void actions.newFolder('')}>
          <FolderPlusIcon />
          {t('notes.newFolder')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => actions.reveal('')}>
          <FolderSearchIcon />
          {t('notes.reveal')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {state.recent.length > 0 && (
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
            {t('notes.switchFolder')}
          </DropdownMenuLabel>
        )}
        {state.recent.map(folder => (
          <DropdownMenuItem
            key={folder.path}
            title={folder.path}
            onSelect={() => void switchFolder(folder.path)}
          >
            <FolderIcon />
            <span className="truncate">{folder.name}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem onSelect={() => void chooseFolder()}>
          <FolderOpenIcon />
          {t('notes.openOtherFolder')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
