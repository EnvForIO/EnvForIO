/**
 * A run in an idea's Results: a dot, two lines and what stands at the end. A
 * click anywhere on it opens it. Other buttons can be in the second line; they
 * take `relative z-1`, as the button of the first covers the row.
 */
import { cn } from '@/lib/utils'

/** null: a ring, nothing is known of it yet. */
export const Dot = ({ color }: { color: string | null }) => (
  <span
    className={cn(
      'mt-1.5 size-2 shrink-0 rounded-full',
      color === null && 'border-[1.5px] border-muted-foreground'
    )}
    style={{ background: color ?? undefined }}
  />
)

/** Its text begins where that of a question or a task does. */
export function Row({
  dot,
  title,
  isOpen,
  onToggle,
  about,
  end,
  children,
}: {
  dot: string | null
  title: string
  isOpen: boolean
  onToggle: () => void
  about: React.ReactNode
  end: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <div className="group relative">
      <div className="relative -mx-2 flex items-start gap-5 rounded-md px-2 py-1.5 hover:bg-accent">
        <Dot color={dot} />
        <div className="min-w-0 flex-1">
          {/* What stands at the end is beside the first line alone: the second
              has the whole width. */}
          <div className="flex items-start gap-5">
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={onToggle}
              className="line-clamp-3 min-w-0 flex-1 text-start break-words text-ui outline-none! after:absolute after:inset-0 after:rounded-md focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
            >
              {title}
            </button>
            <div className="shrink-0 text-xs/5 text-muted-foreground tabular-nums">
              {end}
            </div>
          </div>
          <div className="flex min-w-0 flex-wrap gap-x-3 text-xs text-muted-foreground">
            {about}
          </div>
        </div>
      </div>
      {children}
    </div>
  )
}
