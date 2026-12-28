/**
 * An empty pane or list: what is not there, why, and what to do next.
 * Follows EmptyState of Astryx, Meta's design system (MIT).
 */
import { cn } from '@/lib/utils'

export function EmptyState({
  title,
  description,
  icon,
  compact = false,
  inFlow = false,
  children,
  className,
}: {
  title: string
  description?: string
  icon?: React.ReactNode
  compact?: boolean // inside a list or a tile
  inFlow?: boolean // on a page with more than this
  children?: React.ReactNode // the next step: one button, two at most
  className?: string
}) {
  return (
    <div
      data-empty // see .page-measure
      className={cn(
        'flex flex-col items-center text-center',
        compact ? 'gap-2 px-4 py-6' : 'gap-4 px-6',
        inFlow && 'py-6',
        // Over its whole block, whatever it stands in: one height for all.
        !compact &&
          !inFlow &&
          'pointer-events-none absolute inset-0 before:shrink-0 before:basis-[calc(38%-1rem)] *:pointer-events-auto',
        className
      )}
    >
      {icon && (
        <span className="text-muted-foreground [&_svg]:size-6">{icon}</span>
      )}
      <div className="flex max-w-90 flex-col gap-1 text-balance">
        <p className={compact ? 'text-ui font-medium' : 'type-section'}>
          {title}
        </p>
        {description && (
          <p className="text-ui text-muted-foreground">{description}</p>
        )}
      </div>
      {children && <div className="flex items-center gap-2">{children}</div>}
    </div>
  )
}
