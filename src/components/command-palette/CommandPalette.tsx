/**
 * The command palette (Ctrl+K): type to find a page, a project or an action,
 * Enter to run it. The commands themselves are in `lib/commands`.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useProjects } from '@/api/projects'
import { useUIStore } from '@/store/ui-store'
import { useCommandContext } from '@/hooks/use-command-context'
import {
  executeCommand,
  getAllCommands,
  projectCommands,
  registerCommands,
  type AppCommand,
} from '@/lib/commands'
import { formatShortcutForDisplay } from '@/lib/shortcut'
import {
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
} from '@/components/ui/command'

/**
 * Commands by group. Unsearched, the places to go come first; a search puts
 * the group of its best match first, so Enter runs that.
 */
function groupCommands(
  commands: AppCommand[],
  searching: boolean
): [string, AppCommand[]][] {
  const groups: Record<string, AppCommand[]> = searching
    ? {}
    : { pages: [], projects: [] }
  for (const command of commands)
    (groups[command.group ?? 'other'] ??= []).push(command)
  return Object.entries(groups).filter(([, list]) => list.length > 0)
}

export function CommandPalette() {
  const { t } = useTranslation()
  const commandPaletteOpen = useUIStore(state => state.commandPaletteOpen)
  const setCommandPaletteOpen = useUIStore(state => state.setCommandPaletteOpen)
  const toggleCommandPalette = useUIStore(state => state.toggleCommandPalette)
  const { data: projects } = useProjects()

  useEffect(() => registerCommands(projectCommands(projects ?? [])), [projects])

  // Keyboard shortcut handler
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        toggleCommandPalette()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [toggleCommandPalette])

  return (
    <CommandDialog
      open={commandPaletteOpen}
      onOpenChange={setCommandPaletteOpen}
      title={t('commandPalette.title')}
      description={t('commandPalette.placeholder')}
      // getAllCommands does the searching; cmdk would match ids, not names.
      shouldFilter={false}
    >
      <PaletteContent />
    </CommandDialog>
  )
}

/**
 * Mounted only while the palette is open: every opening starts with an empty
 * search and reads the registry again, so new projects and commands that
 * come and go (show or hide a sidebar) are right.
 */
function PaletteContent() {
  const { t } = useTranslation()
  const setCommandPaletteOpen = useUIStore(state => state.setCommandPaletteOpen)
  const commandContext = useCommandContext()
  const [search, setSearch] = useState('')
  const groups = groupCommands(
    getAllCommands(commandContext, search, t),
    search.trim() !== ''
  )

  const run = async (commandId: string) => {
    setCommandPaletteOpen(false)
    const result = await executeCommand(commandId, commandContext)
    if (!result.success && result.error) {
      commandContext.showToast(result.error, 'error')
    }
  }

  return (
    <>
      <CommandInput
        placeholder={t('commandPalette.placeholder')}
        value={search}
        onValueChange={setSearch}
      />
      <CommandList>
        <CommandEmpty>{t('commandPalette.noResults')}</CommandEmpty>

        {groups.map(([group, commands]) => (
          <CommandGroup key={group} heading={t(`commands.group.${group}`)}>
            {commands.map(command => (
              <CommandItem
                key={command.id}
                value={command.id}
                onSelect={() => void run(command.id)}
              >
                {command.icon && <command.icon className="mr-2 h-4 w-4" />}
                <span className="min-w-0 truncate">
                  {t(command.labelKey, command.labelValues ?? {})}
                </span>
                {command.descriptionKey && (
                  <span className="ml-auto text-xs text-muted-foreground">
                    {t(command.descriptionKey)}
                  </span>
                )}
                {command.shortcut && (
                  <CommandShortcut>
                    {formatShortcutForDisplay(command.shortcut)}
                  </CommandShortcut>
                )}
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
      </CommandList>
    </>
  )
}
