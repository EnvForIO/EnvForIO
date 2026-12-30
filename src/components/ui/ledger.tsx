/**
 * Overview page parts. The headline numbers are one sentence ("5 tasks
 * done, 2h tracked and active 3 of 7 days"), not a row of big figures over
 * small labels; sections open with their title and space, not a rule.
 */
import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

export interface Figure {
  value: string // the number, set in the text's own size, in bold
  label: string // the words after it ("tasks done")
  onClick?: () => void // the figure opens what it counts
}

/** The figures as one sentence: "a, b, c and d." */
export function Summary({ items }: { items: Figure[] }) {
  const { t } = useTranslation()
  return (
    <p className="text-ui text-muted-foreground">
      {items.map((item, i) => {
        const isLast = i === items.length - 1
        const glue =
          i > 0 && t(isLast ? 'list.lastSeparator' : 'list.separator')
        const body = (
          <>
            <strong className="font-semibold text-foreground tabular-nums">
              {item.value}
            </strong>{' '}
            {item.label}
          </>
        )
        return (
          <Fragment key={item.label}>
            {glue}
            {item.onClick ? (
              <button
                type="button"
                onClick={item.onClick}
                className="rounded-sm underline-offset-4 hover:text-foreground hover:underline"
              >
                {body}
              </button>
            ) : (
              <span>{body}</span>
            )}
          </Fragment>
        )
      })}
      {t('list.end')}
    </p>
  )
}

/** A titled part of a page: its title, then its content. */
export function Section({
  title,
  action,
  children,
  className,
}: {
  title: string
  action?: React.ReactNode // e.g. a small button at the right of the title
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={cn('flex min-w-0 flex-col gap-2', className)}>
      <div className="flex min-h-8 items-center gap-2">
        <h2 className="type-section">{title}</h2>
        {action && <div className="ms-auto">{action}</div>}
      </div>
      {children}
    </section>
  )
}
