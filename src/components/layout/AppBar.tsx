/**
 * The top bar of the page area: the page's own tabs or place at the start,
 * the window's buttons at the end, and in between it moves the window. The
 * sidebar beside it reaches the window's top edge. macOS has its window
 * buttons there, and Linux its own title bar above all of this.
 */
import { useTranslation } from 'react-i18next'
import { PanelRightIcon, PictureInPicture2Icon } from 'lucide-react'
import { WindowsWindowControls } from '@/components/titlebar/WindowsWindowControls'
import { Button } from '@/components/ui/button'
import { usePlatform } from '@/hooks/use-platform'
import { commands } from '@/lib/tauri-bindings'
import { BarPlace } from './BarSlot'
import { useUIStore } from '@/store/ui-store'

export function AppBar() {
  const { t } = useTranslation()
  const platform = usePlatform()
  const detailsOpen = useUIStore(state => state.rightSidebarVisible)
  const toggleDetails = useUIStore(state => state.toggleRightSidebar)
  return (
    <div data-tauri-drag-region className="app-bar">
      <BarPlace className="flex h-full min-w-0 flex-1 items-center gap-1" />
      <Button
        variant="ghost"
        size="icon-sm"
        className="app-bar-button"
        title={t('titlebar.float')}
        aria-label={t('titlebar.float')}
        onClick={() => void commands.enterMiniMode()}
      >
        <PictureInPicture2Icon />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        className="app-bar-button"
        title={t(
          detailsOpen
            ? 'titlebar.hideRightSidebar'
            : 'titlebar.showRightSidebar'
        )}
        aria-label={t(
          detailsOpen
            ? 'titlebar.hideRightSidebar'
            : 'titlebar.showRightSidebar'
        )}
        onClick={toggleDetails}
      >
        <PanelRightIcon />
      </Button>
      {platform === 'windows' ? (
        <WindowsWindowControls />
      ) : (
        <span className="w-3" />
      )}
    </div>
  )
}
