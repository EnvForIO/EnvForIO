/**
 * How a sidebar entry looks. The classes are drawn in `look/look.css`, so
 * the lists, the pages, the projects and Reader's feeds match.
 */
import { cn } from '@/lib/utils'

export const navItemClass = (selected: boolean) =>
  cn('nav-item', selected && 'nav-item-on')

/** The count at the end of an entry, always quiet. */
export const navCountClass = () => 'nav-count'
