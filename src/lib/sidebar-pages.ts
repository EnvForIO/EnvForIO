/**
 * The sidebar's pages by the name the start page preference saves them
 * under, in sidebar order: used to open EnvForIO on one of them and to list
 * them in Preferences and the command palette.
 */
import {
  ActivityIcon,
  CalendarRangeIcon,
  ChartColumnIcon,
  HouseIcon,
  LightbulbIcon,
  NotebookPenIcon,
  RssIcon,
  StarIcon,
  SunIcon,
  type LucideIcon,
} from 'lucide-react'
import type { StartPage, TaskView } from '@/lib/tauri-bindings'
import { useJobStore } from '@/store/job-store'
import { useUIStore, type MainPage } from '@/store/ui-store'

interface SidebarPage {
  labelKey: string
  icon: LucideIcon
  open: () => void
}

const list = (view: TaskView, icon: LucideIcon): SidebarPage => ({
  labelKey: `tasks.view.${view}`,
  icon,
  open: () => useUIStore.getState().selectView(view),
})

const page = (name: MainPage, icon: LucideIcon): SidebarPage => ({
  labelKey: `${name}.title`,
  icon,
  open: () => useUIStore.getState().openPage(name),
})

// A Record, so a page added in Rust does not compile until it is here too.
export const SIDEBAR_PAGES: Record<StartPage, SidebarPage> = {
  myDay: list('MyDay', SunIcon),
  important: list('Important', StarIcon),
  tasks: list('Tasks', HouseIcon),
  calendar: page('calendar', CalendarRangeIcon),
  research: page('research', LightbulbIcon),
  notes: page('notes', NotebookPenIcon),
  reader: page('reader', RssIcon),
  monitor: {
    ...page('monitor', ActivityIcon),
    open: () => useJobStore.getState().showMonitor(),
  },
  stats: page('stats', ChartColumnIcon),
}

export const START_PAGES = Object.keys(SIDEBAR_PAGES) as StartPage[]

// A copy of the saved preference, as `ui-theme` is for the theme: the first
// render must not wait for Rust, whose answer may be late or never come.
const REMEMBERED = 'ui-start-page'

/** Called whenever the preferences are read or saved (`services/preferences.ts`). */
export const rememberStartPage = (page: StartPage): void =>
  localStorage.setItem(REMEMBERED, page)

/** Opens the page chosen in Preferences, or My Day when none is remembered. */
export function openStartPage(): void {
  const page = START_PAGES.find(id => id === localStorage.getItem(REMEMBERED))
  SIDEBAR_PAGES[page ?? 'myDay'].open()
}
