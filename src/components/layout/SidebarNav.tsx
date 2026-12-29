/**
 * The left sidebar's built-in lists, each with its count of open tasks,
 * then the full pages. Projects follow in `SidebarProjects`.
 */
import { useTranslation } from 'react-i18next'
import {
  ActivityIcon,
  CalendarRangeIcon,
  ChartColumnIcon,
  LightbulbIcon,
  NotebookPenIcon,
  RssIcon,
  HouseIcon,
  StarIcon,
  SunIcon,
  type LucideIcon,
} from 'lucide-react'
import { useJobStore } from '@/store/job-store'
import { useTasks } from '@/api/tasks'
import type { TaskView } from '@/lib/tauri-bindings'
import { navCountClass, navItemClass, useFoldedName } from './nav-item'
import { isResearchTab } from '@/pages/research/tabs'
import { countOpen } from '@/pages/tasks/nest'
import { useUIStore, type MainPage } from '@/store/ui-store'

const VIEWS: { view: TaskView; icon: LucideIcon }[] = [
  { view: 'MyDay', icon: SunIcon },
  { view: 'Important', icon: StarIcon },
  { view: 'Tasks', icon: HouseIcon },
]

function NavItem({ view, icon: Icon }: { view: TaskView; icon: LucideIcon }) {
  const { t } = useTranslation()
  const selected = useUIStore(
    state =>
      state.selectedProjectId === null &&
      state.page === null &&
      state.selectedView === view
  )
  const selectView = useUIStore(state => state.selectView)
  const { data: tasks = [] } = useTasks(view)
  const foldedName = useFoldedName(t(`tasks.view.${view}`))
  const openCount = countOpen(tasks)

  return (
    <button
      type="button"
      onClick={() => selectView(view)}
      className={navItemClass(selected)}
      {...foldedName}
    >
      <Icon className="nav-icon" />
      <span className="nav-label">{t(`tasks.view.${view}`)}</span>
      {openCount > 0 && <span className={navCountClass()}>{openCount}</span>}
    </button>
  )
}

function PageItem({ page, icon: Icon }: { page: MainPage; icon: LucideIcon }) {
  const { t } = useTranslation()
  // Research stays lit on any of its tabs and on a paper's map, Notes on
  // its graph.
  const open = useUIStore(
    state =>
      state.page === page ||
      (page === 'notes' && state.page === 'noteGraph') ||
      (page === 'research' &&
        (isResearchTab(state.page) || state.page === 'paperMap'))
  )
  const openPage = useUIStore(state => state.openPage)
  const openResearch = useUIStore(state => state.openResearch)
  const foldedName = useFoldedName(t(`${page}.title`))
  return (
    <button
      type="button"
      onClick={() => {
        // From its start, also when one machine is open in it.
        if (page === 'monitor') useJobStore.getState().showMonitor()
        else if (page === 'research') openResearch()
        else openPage(page)
      }}
      className={navItemClass(open)}
      {...foldedName}
    >
      <Icon className="nav-icon" />
      <span className="nav-label">{t(`${page}.title`)}</span>
    </button>
  )
}

export function SidebarNav() {
  return (
    <nav className="nav">
      <div className="nav-group">
        {VIEWS.map(item => (
          <NavItem key={item.view} {...item} />
        ))}
        <PageItem page="calendar" icon={CalendarRangeIcon} />
      </div>
      <div className="nav-group">
        <PageItem page="research" icon={LightbulbIcon} />
        <PageItem page="notes" icon={NotebookPenIcon} />
        <PageItem page="reader" icon={RssIcon} />
      </div>
      <div className="nav-group">
        <PageItem page="monitor" icon={ActivityIcon} />
        <PageItem page="stats" icon={ChartColumnIcon} />
      </div>
    </nav>
  )
}
