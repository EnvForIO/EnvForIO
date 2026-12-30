/**
 * The one control for picking one of a few views or filters: a grey track
 * with the chosen option raised on it, used on Tasks, projects, Calendar,
 * Stats and Reader. Built on native radio buttons (modern-web-guidance
 * `browser-ui-theming`), so the arrow keys move between options and a
 * screen reader hears a radio group, with the styling read from
 * `:has(:checked)`.
 */
import { useId } from 'react'
import { cn } from '@/lib/utils'

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  label: string // what is being chosen, for screen readers
  className?: string
}) {
  const name = useId()
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        // On the page's own ground also in a popover: in dark that is lighter,
        // and the words on the track would be too faint on it.
        'inline-flex max-w-full shrink-0 flex-wrap items-center gap-0.5 rounded-lg bg-background bg-linear-(--track) p-0.5 [--track:var(--color-neutral),var(--color-neutral)]',
        className
      )}
    >
      {options.map(option => (
        <label
          key={option.value}
          className="flex h-7 items-center rounded-[calc(var(--radius)-2px)] px-3 text-ui font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground has-[:checked]:bg-background has-[:checked]:text-foreground has-[:checked]:shadow-sm dark:has-[:checked]:bg-foreground/20 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring"
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
            className="sr-only"
          />
          {option.label}
        </label>
      ))}
    </div>
  )
}
