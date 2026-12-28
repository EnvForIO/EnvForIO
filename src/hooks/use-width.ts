/** A column's width in px: the one it was dragged to, or its first one. */
import { useScaled } from '@/hooks/use-scaled'
import { useLayoutStore, WIDTHS, type Column } from '@/store/layout-store'

export function useWidth(column: Column): number {
  const first = useScaled(WIDTHS[column].first)
  return useLayoutStore(state => state.widths[column] ?? first)
}
