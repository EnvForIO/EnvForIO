/** One line of the timeline: its dot, what it is, and its date at the end. */
import { cn } from '@/lib/utils'

export function DateRow({
  mark,
  label,
  about,
  tone,
  children,
}: {
  mark: 'done' | 'open' | React.ReactNode // or what takes the place of the dot
  label: React.ReactNode
  about?: string | null // after it, small: "due Mar 3"
  tone?: string // of what is near or late
  children: React.ReactNode // the date
}) {
  return (
    <li className="group relative flex min-h-8 items-start gap-4 before:absolute before:start-[0.21875rem] before:top-4 before:h-full before:w-px before:bg-border last:before:hidden">
      {mark === 'done' || mark === 'open' ? (
        <span
          aria-hidden="true"
          className={cn(
            'z-1 mt-3 size-2 shrink-0 rounded-full',
            mark === 'done'
              ? 'bg-primary'
              : 'border-[1.5px] border-muted-foreground bg-background'
          )}
        />
      ) : (
        mark
      )}
      <span className="min-w-0 flex-1 py-1.5 text-ui wrap-anywhere">
        <span className={tone}>{label}</span>
        {about && (
          <span className="ms-2 text-xs text-muted-foreground tabular-nums">
            {about}
          </span>
        )}
      </span>
      <span className="flex min-h-8 shrink-0 items-center text-ui text-muted-foreground tabular-nums">
        {children}
      </span>
    </li>
  )
}
