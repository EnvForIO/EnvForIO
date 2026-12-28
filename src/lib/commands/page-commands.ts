/**
 * Open a page from the palette: every sidebar page, and Research's Ideas and
 * Library tabs. Research itself opens its Overview tab.
 */
import { LibraryIcon, LightbulbIcon } from 'lucide-react'
import { SIDEBAR_PAGES, START_PAGES } from '@/lib/sidebar-pages'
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
]
