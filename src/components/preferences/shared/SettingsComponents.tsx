/**
 * How a preference looks: its name and what it does at the start, its
 * control at the end of the same line, under the title of its section.
 */
import type { ReactNode } from 'react'

export function SettingsField({
  label,
  children,
  description,
}: {
  label: string
  children: ReactNode
  description?: string
}) {
  return (
    <div
      data-field
      className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-2.5"
    >
      <div className="min-w-56 flex-1">
        <p className="text-sm font-medium">{label}</p>
        {description && (
          <p className="mt-0.5 text-xs text-pretty text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      <div className="max-w-full">{children}</div>
    </div>
  )
}

export function SettingsSection({
  title,
  children,
}: {
  title?: string // without: the pane's own title says it
  children: ReactNode
}) {
  return (
    <section>
      {title && (
        <h3 className="mb-1 font-title text-base font-semibold">{title}</h3>
      )}
      <div className="flex flex-col [&>[data-field]+[data-field]]:border-t">
        {children}
      </div>
    </section>
  )
}
