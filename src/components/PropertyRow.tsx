/**
 * One property of an item, as a line of text rather than a form field: a
 * muted name in a fixed column, then its value, so a list of properties
 * reads like a page (as in Notion and Anytype). The value's control takes
 * `QUIET_CONTROL` from `quiet-control.ts`.
 */
import { useId } from 'react'

export function PropertyRow({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  const id = useId()
  return (
    // A named group, so a screen reader says which property a bare date is.
    <div role="group" aria-labelledby={id} className="flex items-start">
      <span
        id={id}
        className="w-24 shrink-0 wrap-anywhere text-ui/8 text-muted-foreground"
      >
        {label}
      </span>
      <div className="flex min-h-8 min-w-0 flex-1 flex-col items-start">
        {children}
      </div>
    </div>
  )
}

/** A line under a value that explains it; lines up with the value's text. */
export function PropertyNote({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex max-w-full flex-wrap items-center gap-x-3 px-2 pb-1.5 text-xs text-muted-foreground">
      {children}
    </div>
  )
}

/** A choice with its colour, in a select's list and as its value. */
export function ColorOption({
  color,
  label,
}: {
  color: string
  label: string
}) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span
        className="size-2 shrink-0 rounded-full"
        style={{ background: color }}
      />
      <span className="truncate">{label}</span>
    </span>
  )
}
