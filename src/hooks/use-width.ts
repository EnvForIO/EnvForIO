/** A column's width in px: the one it was dragged to, or its first one. */
import { useScaled } from '@/hooks/use-scaled'
import { useWindowWidth } from '@/hooks/use-window-width'
import { useLayoutStore, WIDTHS, type Column } from '@/store/layout-store'

export function useWidth(column: Column): number {
  const { first, limits, share } = WIDTHS[column]
  const scaled = useScaled(first)
  const wide = useWindowWidth()
  const [least, most] = limits
  const fitting =
    share === undefined
      ? scaled
      : Math.round(Math.min(most, Math.max(least, wide * share)))
  return useLayoutStore(state => state.widths[column] ?? fitting)
}
