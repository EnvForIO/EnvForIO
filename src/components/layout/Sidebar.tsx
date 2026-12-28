/**
 * The left sidebar, as tall as the window: fold button on top, the lists
 * and pages, the projects, the running timer, and Preferences at the foot.
 * Folded it is a rail of icons; open, its edge can be dragged. On macOS the
 * window buttons are at its top.
 */
import { useTranslation } from 'react-i18next'
import { PanelLeftIcon, SearchIcon, SettingsIcon } from 'lucide-react'
import { MacOSWindowControls } from '@/components/titlebar/MacOSWindowControls'
import { Button } from '@/components/ui/button'
import { useIsMacOS } from '@/hooks/use-platform'
import { useWidth } from '@/hooks/use-width'
import { SidebarTimer } from '@/pages/timer/SidebarTimer'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/store/ui-store'
import { navItemClass } from './nav-item'
import { Resizer } from './Resizer'
import { SidebarNav } from './SidebarNav'
import { SidebarProjects } from './SidebarProjects'

export function Sidebar() {
  const { t } = useTranslation()
  const isOpen = useUIStore(state => state.leftSidebarVisible)
  const toggle = useUIStore(state => state.toggleLeftSidebar)
  const openSearch = useUIStore(state => state.toggleCommandPalette)
  const openPreferences = useUIStore(state => state.togglePreferences)
  const width = useWidth('sidebar')
  const fold = t(
    isOpen ? 'titlebar.hideLeftSidebar' : 'titlebar.showLeftSidebar'
  )
  const hasLights = useIsMacOS() // its window buttons, at this corner
  const foldButton = (
    <Button
      variant="ghost"
      size="icon-sm"
      className="app-bar-button"
      title={fold}
      aria-label={fold}
      aria-expanded={isOpen}
      onClick={toggle}
    >
      <PanelLeftIcon />
    </Button>
  )
  return (
    <>
      <aside
        className="app-sidebar"
        data-folded={!isOpen}
        data-lights={hasLights}
        style={isOpen ? { width } : undefined}
      >
        <div
          data-tauri-drag-region
          className={cn('app-sidebar-top', !isOpen && 'justify-center px-0')}
        >
          {hasLights && <MacOSWindowControls className="px-1.5" />}
          {(isOpen || !hasLights) && foldButton}
          {isOpen && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="app-bar-button ms-auto"
              title={t('layout.search')}
              aria-label={t('layout.search')}
              onClick={openSearch}
            >
              <SearchIcon />
            </Button>
          )}
        </div>
        {!isOpen && hasLights && (
          <div className="flex justify-center pb-2">{foldButton}</div>
        )}
        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto no-scrollbar">
          <SidebarNav />
          <SidebarProjects />
        </div>
        <SidebarTimer />
        <div className="app-sidebar-foot">
          <button
            type="button"
            className={navItemClass(false)}
            title={isOpen ? undefined : t('titlebar.settings')}
            onClick={openPreferences}
          >
            <SettingsIcon className="nav-icon" />
            <span className="nav-label">{t('titlebar.settings')}</span>
          </button>
        </div>
      </aside>
      {isOpen && <Resizer column="sidebar" />}
    </>
  )
}
