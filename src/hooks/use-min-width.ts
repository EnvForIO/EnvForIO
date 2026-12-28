/** Whether the window is at least `px` wide, for what CSS alone cannot do. */
import { useSyncExternalStore } from 'react'

export function useMinWidth(px: number): boolean {
  return useSyncExternalStore(
    onChange => {
      window.addEventListener('resize', onChange)
      return () => window.removeEventListener('resize', onChange)
    },
    () => window.innerWidth >= px
  )
}
