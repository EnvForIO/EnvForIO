/**
 * How controls look on a page that reads like text: plain, with a wash
 * (and arrow) only on hover, on keyboard focus or while open.
 */
import { cn } from '@/lib/utils'

/** For an `Input`, `SelectTrigger`, `DatePicker` or `Button` used as the value
 * of a `PropertyRow`. */
export const QUIET_CONTROL = cn(
  // With the border of 1px: the text lines up with an 8px padding.
  'h-8 border-transparent bg-transparent text-foreground px-[calc(0.5rem-1px)] font-normal shadow-none has-[>svg]:px-[calc(0.5rem-1px)]',
  'hover:bg-accent active:bg-pressed data-[state=open]:bg-accent',
  '[&>svg]:opacity-0 hover:[&>svg]:opacity-50 focus-visible:[&>svg]:opacity-50 data-[state=open]:[&>svg]:opacity-50'
)

/** For a `SelectTrigger` that filters a page: the choice as a word with its
 * arrow, as the menus above a list. */
export const FILTER_SELECT =
  'w-fit bg-transparent px-2 font-medium hover:bg-accent data-[state=open]:bg-accent'

/**
 * For a `Textarea` that is text on the page, such as a title or a
 * description. The box hangs in the margin, so the text itself stays on the
 * page's left edge.
 */
export const PAGE_TEXT =
  '-mx-2 w-[calc(100%+1rem)] resize-none border-transparent bg-transparent px-[calc(0.5rem-1px)] shadow-none hover:bg-accent focus-visible:bg-transparent'
