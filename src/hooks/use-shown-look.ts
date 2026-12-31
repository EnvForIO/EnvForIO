/** What is on the page now: light or dark, and the palette chosen for it. */
import { useSyncExternalStore } from 'react'
import type { Side } from '@/lib/palette'

const root = document.documentElement

function subscribe(onChange: () => void): () => void {
  const changed = new MutationObserver(onChange)
  changed.observe(root, { attributeFilter: ['class', 'data-palette'] })
  return () => changed.disconnect()
}

export const useShownPalette = (): string =>
  useSyncExternalStore(subscribe, () => root.dataset.palette ?? 'petrol')

export const useShownSide = (): Side =>
  useSyncExternalStore(subscribe, () =>
    root.classList.contains('dark') ? 'dark' : 'light'
  )
