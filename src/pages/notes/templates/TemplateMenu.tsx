/**
 * The arrow beside "New note": the templates in the notes folder. EnvForIO's
 * own four are offered while none of them is there, and written once a note
 * is made from one or somebody wants to change them; opening the menu writes
 * nothing.
 */
import { useTranslation } from 'react-i18next'
import {
  ChevronDownIcon,
  FileTextIcon,
  FolderOpenIcon,
  SquarePenIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { useNoteTemplates, writeFirstTemplates } from '@/api/note-templates'
import { Button } from '@/components/ui/button'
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
import type { NoteTemplates } from '@/lib/tauri-bindings'
import { useNotesStore } from '@/store/notes-store'
import { useUIStore } from '@/store/ui-store'
import { useTemplateStore } from './template-store'

async function changeTemplates(now: NoteTemplates): Promise<void> {
  try {
    const isFirst = now.templates.some(template => template.isFirst)
    const { folder, templates } = isFirst ? await writeFirstTemplates() : now
    const [first] = templates
    useNotesStore.getState().setFolderOpen(folder, true)
    if (first) useUIStore.getState().openNote(first.path)
  } catch (error) {
    toast.error(errorText(error))
  }
}

export function TemplateMenu({ onNew }: { onNew: () => void }) {
  const { t } = useTranslation()
  const { data } = useNoteTemplates()
  const isOpen = useTemplateStore(state => state.isMenuOpen)
  const setOpen = useTemplateStore(state => state.setMenuOpen)
  const ask = useTemplateStore(state => state.ask)
  const label = t('templates.menu')
  const templates = data?.templates ?? []
  return (
    <DropdownMenu open={isOpen} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          size="icon-sm"
          variant="ghost"
          className="-ms-1.5 w-5"
          aria-label={label}
          title={label}
        >
          <ChevronDownIcon className="size-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-w-80 min-w-56">
        <DropdownMenuItem onSelect={() => setTimeout(onNew)}>
          <SquarePenIcon />
          {t('templates.empty')}
          <DropdownMenuShortcut>
            {formatShortcutForDisplay('CmdOrCtrl+N')}
          </DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
          {t('templates.from')}
        </DropdownMenuLabel>
        {templates.map(({ path, name }) => (
          <DropdownMenuItem
            key={path}
            // After the menu has given the focus back.
            onSelect={() => setTimeout(() => ask(path))}
          >
            <FileTextIcon />
            <span className="truncate">{name}</span>
          </DropdownMenuItem>
        ))}
        {data && templates.some(template => template.isFirst) && (
          <p className="px-3 pt-1 pb-1.5 text-xs text-muted-foreground">
            {t('templates.firstHint', { folder: data.folder })}
          </p>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={!data}
          onSelect={() => data && void changeTemplates(data)}
        >
          <FolderOpenIcon />
          {t('templates.change')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
