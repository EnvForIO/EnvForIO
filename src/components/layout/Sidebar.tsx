/**
 * The left sidebar, as tall as the window: fold button and logo on top, the lists
 * and pages, the projects, the running timer, and Preferences at the foot.
 * Folded it is a rail of icons; open, its edge can be dragged. On macOS the
 * window buttons are at its top.
 */
import { useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { PanelLeftIcon, SearchIcon, SettingsIcon } from 'lucide-react'
import { MacOSWindowControls } from '@/components/titlebar/MacOSWindowControls'
import { Button } from '@/components/ui/button'
import { Wordmark } from '@/components/Wordmark'
import { useIsMacOS } from '@/hooks/use-platform'
import { useRail } from '@/hooks/use-rail'
import { useWidth } from '@/hooks/use-width'
import { SidebarTimer } from '@/pages/timer/SidebarTimer'
import { arrive } from '@/lib/motion'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/store/ui-store'
import { navItemClass } from './nav-item'
import { Resizer } from './Resizer'
import { SidebarNav } from './SidebarNav'
import { SidebarProjects } from './SidebarProjects'

/** Folding is done at once, as the page beside it has another width with it;
 *  the names that are there again come from the icons. */
function useNamesArrive(isOpen: boolean) {
  const sidebar = useRef<HTMLElement>(null)
  const wasOpen = useRef(isOpen)
  useLayoutEffect(() => {
    if (isOpen && !wasOpen.current && sidebar.current)
      arrive(
        sidebar.current.querySelectorAll(
          '.nav-label, .nav-count, .nav-heading'
        ),
        'start'
      )
    wasOpen.current = isOpen
  }, [isOpen])
  return sidebar
}

export function Sidebar() {
  const { t } = useTranslation()
  useRail()
  const isOpen = useUIStore(state => state.leftSidebarVisible)
  const toggle = useUIStore(state => state.toggleLeftSidebar)
  const openSearch = useUIStore(state => state.toggleCommandPalette)
  const openPreferences = useUIStore(state => state.togglePreferences)
  const width = useWidth('sidebar')
  const sidebar = useNamesArrive(isOpen)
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
      keys="CmdOrCtrl+1"
      aria-expanded={isOpen}
      onClick={toggle}
    >
      <PanelLeftIcon />
    </Button>
  )
  return (
    <>
      <aside
        ref={sidebar}
        className="app-sidebar"
        data-folded={!isOpen}
        data-lights={hasLights}
        style={isOpen ? { width } : undefined}
      >
        <div
          data-tauri-drag-region
          className={cn(
            'app-sidebar-top @container',
            !isOpen && 'justify-center px-0'
          )}
        >
          {hasLights && <MacOSWindowControls className="px-1.5" />}
          {(isOpen || !hasLights) && foldButton}
          {/* Not where it would touch the magnifier: narrow, or large text. */}
          {isOpen && !hasLights && (
            <Wordmark className="ms-2 hidden h-4.5 text-primary @min-[10.5rem]:block" />
          )}
          {isOpen && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="app-bar-button ms-auto"
              title={t('layout.search')}
              keys="CmdOrCtrl+K"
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
            aria-label={isOpen ? undefined : t('titlebar.settings')}
            {...tip(isOpen ? undefined : t('titlebar.settings'))}
            onClick={openPreferences}
            data-way="settings" // lib/own-css/check.ts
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
