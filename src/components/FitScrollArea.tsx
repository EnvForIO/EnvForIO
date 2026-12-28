/**
 * A scroll area that only scrolls down and keeps its content as wide as
 * itself, for lists with long titles.
 *
 * Radix wraps scrolled content in a `display: table` div, which grows to the
 * longest line instead of the pane, so nothing truncates and the right side
 * (dates, buttons) is pushed out of view. Here the wrapper is a plain block.
 */
import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'

export function FitScrollArea({
  className,
  ...props
}: React.ComponentProps<typeof ScrollArea>) {
  return (
    <ScrollArea
      className={cn(
        '[&>[data-slot=scroll-area-viewport]>div]:block!',
        className
      )}
      {...props}
    />
  )
}
