/** The Jobs view's parts: a titled tile of rows, and one such row. */
import { cn } from '@/lib/utils'
import { Tile } from '../parts'

export function Panel({
  title,
  action,
  lead,
  empty,
  children,
}: {
  title: string
  action?: React.ReactNode // at the end of the title's line
  lead?: React.ReactNode // above the rows, also when there are none
  empty: string | false // said instead of the rows when there are none
  children: React.ReactNode
}) {
  return (
    <Tile>
      <div className="mb-2 flex min-h-7 items-center justify-between">
        <h2 className="type-section">{title}</h2>
        {action}
      </div>
      {lead}
      {empty ? (
        <p className="py-1.5 text-sm text-[var(--m-muted)]">{empty}</p>
      ) : (
        <div className="-mx-2 flex flex-col">{children}</div>
      )}
    </Tile>
  )
}

/** `pressed` makes the row a toggle; without it the row just opens something. */
export function Row({
  pressed,
  onClick,
  children,
}: {
  pressed?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-start text-sm tabular-nums hover:bg-accent',
        pressed && 'bg-selected hover:bg-selected'
      )}
    >
      {children}
    </button>
  )
}
