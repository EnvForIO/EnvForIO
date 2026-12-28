/**
 * How much of something is done, 0 to 100.
 * Follows ProgressBar of Astryx, Meta's design system (MIT). Thinner than theirs (6px): it sits in rows.
 */
import { cn } from '@/lib/utils'

export function ProgressBar({
  value,
  label,
  color = 'var(--primary)',
  className,
}: {
  value: number
  label: string // for screen readers
  color?: string
  className?: string
}) {
  const share = Math.min(100, Math.max(0, value))
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(share)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn(
        'track h-1.5 min-w-8 flex-1 overflow-hidden rounded-full bg-neutral',
        className
      )}
    >
      <div
        className="h-full rounded-full"
        style={{ width: `${share}%`, background: color }}
      />
    </div>
  )
}
