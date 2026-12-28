/**
 * How a sidebar entry looks. The classes are drawn in `frame.css`, so
 * the lists, the pages, the projects and Reader's feeds match.
 */
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/store/ui-store'

export const navItemClass = (selected: boolean) =>
  cn('nav-item', selected && 'nav-item-on')

/** The count at the end of an entry, always quiet. */
export const navCountClass = () => 'nav-count'

/** An entry's name for the folded sidebar, where only its icon shows. */
export function useFoldedName(name: string) {
  const isOpen = useUIStore(state => state.leftSidebarVisible)
  return isOpen ? {} : { 'aria-label': name, ...tip(name) }
}
