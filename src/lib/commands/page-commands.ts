/**
 * Open a page from the palette: every sidebar page, and Research's Ideas and
 * Library tabs. Research itself opens its Overview tab. Also today's note,
 * the week's, a new one, and syncing with Zotero, which shows how it went in the Library.
 */
import {
  CalendarDaysIcon,
  CalendarRangeIcon,
  LibraryIcon,
  LightbulbIcon,
  RefreshCwIcon,
  SquarePenIcon,
  WaypointsIcon,
} from 'lucide-react'
import { openDailyNote, startNote } from '@/api/notes'
import { draftWeekNote } from '@/api/week-note'
import { syncZotero } from '@/api/zotero'
import { queryClient } from '@/lib/query-client'
import { openGraph, openGraphAround } from '@/pages/notes/graph/graph-store'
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
    id: 'week-note',
    labelKey: 'commands.weekNote.label',
    descriptionKey: 'commands.weekNote.description',
    icon: CalendarRangeIcon,
    group: 'pages',
    execute: () => draftWeekNote(0),
  },
  {
    id: 'last-week-note',
    labelKey: 'commands.lastWeekNote.label',
    descriptionKey: 'commands.weekNote.description',
    icon: CalendarRangeIcon,
    group: 'pages',
    execute: () => draftWeekNote(-1),
  },
  {
    id: 'new-note',
    labelKey: 'notes.new',
    descriptionKey: 'notes.title',
    icon: SquarePenIcon,
    group: 'pages',
    execute: () => startNote(''),
  },
  {
    id: 'note-graph',
    labelKey: 'noteGraph.open',
    descriptionKey: 'notes.title',
    icon: WaypointsIcon,
    group: 'pages',
    keywords: ['graph', 'map', 'links', 'notes', 'network'],
    execute: openGraph,
  },
  {
    id: 'note-graph-around',
    labelKey: 'noteGraph.openAround',
    descriptionKey: 'notes.title',
    icon: WaypointsIcon,
    group: 'pages',
    keywords: ['graph', 'map', 'links', 'local', 'network'],
    execute: () => {
      const { notePath } = useUIStore.getState()
      if (notePath !== null) openGraphAround(notePath)
    },
    isAvailable: () => useUIStore.getState().notePath !== null,
  },
]
