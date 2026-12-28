/** The window's width in px, as it changes. */
import { useSyncExternalStore } from 'react'

const onResize = (listener: () => void) => {
  window.addEventListener('resize', listener)
  return () => window.removeEventListener('resize', listener)
}

export const useWindowWidth = (): number =>
  useSyncExternalStore(onResize, () => window.innerWidth)
