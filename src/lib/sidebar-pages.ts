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
  RssIcon,
  StarIcon,
  SunIcon,
  type LucideIcon,
} from 'lucide-react'
import { logger } from '@/lib/logger'
import { commands, type StartPage, type TaskView } from '@/lib/tauri-bindings'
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
  reader: page('reader', RssIcon),
  monitor: page('monitor', ActivityIcon),
  stats: page('stats', ChartColumnIcon),
}

export const START_PAGES = Object.keys(SIDEBAR_PAGES) as StartPage[]

const LONGEST_WAIT = 1000 // ms; the answer usually takes under 120

/**
 * Opens the page chosen in Preferences; My Day when it cannot be read.
 *
 * NOTE: the first render waits for this, so it must always finish: an answer
 * that never came would leave the window empty. Past LONGEST_WAIT the app
 * opens on My Day instead.
 */
export async function openStartPage(): Promise<void> {
  try {
    const result = await Promise.race([
      commands.loadPreferences(),
      new Promise<null>(done => setTimeout(() => done(null), LONGEST_WAIT)),
    ])
    if (result === null) logger.warn('No answer in time for the start page')
    else if (result.status === 'ok')
      SIDEBAR_PAGES[result.data.start_page ?? 'myDay'].open()
  } catch (error) {
    // Never keep the window from opening over this.
    logger.warn('Could not open the start page', { error })
  }
}
