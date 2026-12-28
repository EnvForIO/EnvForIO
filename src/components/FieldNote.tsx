/**
 * The line under a field that says what is wrong with what was typed, or how
 * it was read. It is there also while it is empty, so that screen readers
 * announce it when it comes; the field points to it with `aria-describedby`.
 */
import { cn } from '@/lib/utils'

export function FieldNote({
  id,
  isWrong = true,
  className,
  children,
}: {
  id: string
  isWrong?: boolean
  className?: string
  children: React.ReactNode
}) {
  return (
    <p
      id={id}
      aria-live="polite"
      className={cn(
        'text-xs',
        isWrong ? 'text-destructive' : 'text-muted-foreground',
        className
      )}
    >
      {children}
    </p>
  )
}
