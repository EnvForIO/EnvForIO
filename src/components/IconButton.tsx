/**
 * A bare icon that is a button: it looks like the icon alone, but takes
 * clicks on 28 px around it, and says its name in a tip and to screen
 * readers. For an icon with a button's look use `Button` with `icon-sm`.
 */
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'

export function IconButton({
  label,
  keys,
  className,
  ...props
}: React.ComponentProps<'button'> & { label: string; keys?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      {...tip(label, keys)}
      className={cn(
        // Laid over the button, so nothing around it moves.
        'relative after:absolute after:top-1/2 after:left-1/2 after:size-7 after:-translate-1/2',
        className
      )}
      {...props}
    />
  )
}
