/**
 * How controls look on a page that reads like text: plain, with an outline
 * (and arrow) only on hover, on keyboard focus or while open.
 */
import { cn } from '@/lib/utils'

/** For an `Input`, `SelectTrigger`, `DatePicker` or `Button` used as the value
 * of a `PropertyRow`. */
export const QUIET_CONTROL = cn(
  // 7px and the 1px border: the text lines up with an 8px padding.
  'h-8 border-transparent bg-transparent px-[7px] font-normal shadow-none has-[>svg]:px-[7px]',
  'hover:border-input hover:bg-transparent data-[state=open]:border-input',
  'dark:border-transparent dark:bg-transparent dark:hover:border-input dark:hover:bg-transparent',
  '[&>svg]:opacity-0 hover:[&>svg]:opacity-50 focus-visible:[&>svg]:opacity-50 data-[state=open]:[&>svg]:opacity-50'
)

/**
 * For a `Textarea` that is text on the page, such as a title or a
 * description. The box hangs in the margin, so the text itself stays on the
 * page's left edge.
 */
export const PAGE_TEXT =
  '-mx-2 w-[calc(100%+1rem)] resize-none border-transparent bg-transparent px-[7px] shadow-none hover:border-input dark:bg-transparent'
