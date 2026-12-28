/**
 * Folds the sidebar to its rail of icons while the window is narrow, and
 * opens it again when there is room, if it was open before. The user can
 * still open it in a narrow window: only crossing the width changes it.
 */
import { useEffect } from 'react'
import { useUIStore } from '@/store/ui-store'

const NARROW = '(max-width: 1099px)'

export function useRail(): void {
  useEffect(() => {
    const narrow = window.matchMedia(NARROW)
    let wasOpen = useUIStore.getState().leftSidebarVisible
    const fit = () => {
      const { leftSidebarVisible, setLeftSidebarVisible } =
        useUIStore.getState()
      if (narrow.matches) wasOpen = leftSidebarVisible
      setLeftSidebarVisible(narrow.matches ? false : wasOpen)
    }
    if (narrow.matches) fit()
    narrow.addEventListener('change', fit)
    return () => narrow.removeEventListener('change', fit)
  }, [])
}
