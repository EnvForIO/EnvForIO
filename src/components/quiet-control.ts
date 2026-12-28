/**
 * How a control in a property list looks (see `PropertyRow`): plain text
 * whose outline and arrow show only on hover, on keyboard focus or while it
 * is open.
 */
import { cn } from '@/lib/utils'

/** For an `Input`, `SelectTrigger` or `DatePicker` used as a value. */
export const QUIET_CONTROL = cn(
  // 7px and the 1px border: the text lines up with an 8px padding.
  'h-8 border-transparent bg-transparent px-[7px] font-normal shadow-none has-[>svg]:px-[7px]',
  'hover:border-input hover:bg-transparent data-[state=open]:border-input',
  'dark:border-transparent dark:bg-transparent dark:hover:border-input dark:hover:bg-transparent',
  '[&>svg]:opacity-0 hover:[&>svg]:opacity-50 focus-visible:[&>svg]:opacity-50 data-[state=open]:[&>svg]:opacity-50'
)
