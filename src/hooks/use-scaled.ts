/** px of the default text size, at the size chosen in Preferences. */
import { useSyncExternalStore } from 'react'
import { onTextSize, scaled } from '@/lib/text-size'

export const useScaled = (px: number): number =>
  useSyncExternalStore(onTextSize, () => scaled(px))
