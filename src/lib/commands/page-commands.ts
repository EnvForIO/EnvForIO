/**
 * Open a page from the palette: every sidebar page, and Research's Ideas and
 * Library tabs. Research itself opens its Overview tab. Also today's note, a
 * new one, and syncing with Zotero, which shows how it went in the Library.
 */
import {
  CalendarDaysIcon,
  LibraryIcon,
  LightbulbIcon,
  RefreshCwIcon,
  SquarePenIcon,
} from 'lucide-react'
import { openDailyNote, startNote } from '@/api/notes'
import { syncZotero } from '@/api/zotero'
import { queryClient } from '@/lib/query-client'
import { SIDEBAR_PAGES, START_PAGES } from '@/lib/sidebar-pages'
import { commands } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import type { AppCommand } from './types'

const sidebarCommands = START_PAGES.map((id): AppCommand => {
  const { labelKey, icon, open } = SIDEBAR_PAGES[id]
  return {
    id: `open-page-${id}`,
    labelKey,
    // Also makes "overview" find it.
    descriptionKey: id === 'research' ? 'research.tab.overview' : undefined,
    icon,
    group: 'pages',
    execute: open,
  }
})

export const pageCommands: AppCommand[] = [
  ...sidebarCommands,
  {
    id: 'open-page-ideas',
    labelKey: 'ideas.title',
    descriptionKey: 'research.title',
    icon: LightbulbIcon,
    group: 'pages',
    execute: () => useUIStore.getState().openPage('ideas'),
  },
  {
    id: 'open-page-papers',
    labelKey: 'papers.title',
    descriptionKey: 'research.title',
    icon: LibraryIcon,
    group: 'pages',
    execute: () => useUIStore.getState().openPage('papers'),
  },
  {
    id: 'sync-zotero',
    labelKey: 'commands.syncZotero.label',
    descriptionKey: 'commands.syncZotero.description',
    icon: RefreshCwIcon,
    group: 'pages',
    keywords: ['zotero', 'refresh', 'library', 'papers'],
    execute: async () => {
      useUIStore.getState().openPage('papers')
      // Not connected yet: the page says what connecting does, with its button.
      const known = await commands.zoteroStatus()
      if (known.status === 'ok' && known.data.readAt)
        await syncZotero(queryClient)
    },
  },
  {
    id: 'open-daily-note',
    labelKey: 'notes.today',
    descriptionKey: 'notes.title',
    icon: CalendarDaysIcon,
    group: 'pages',
    shortcut: 'CmdOrCtrl+J',
    execute: openDailyNote,
  },
  {
    id: 'new-note',
    labelKey: 'notes.new',
    descriptionKey: 'notes.title',
    icon: SquarePenIcon,
    group: 'pages',
    execute: () => startNote(''),
  },
]
