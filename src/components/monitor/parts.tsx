/**
 * The Monitor page's small parts (colours from the `.monitor` variables in
 * App.css): a white tile, a meter and a status with its dot.
 */
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { statusColor, type Status } from './machine'

export function Tile({
  className,
  children,
}: {
  className?: string
  children: React.ReactNode
}) {
  return (
    <div
      className={cn(
        'monitor-tile min-w-0 rounded-xl bg-[var(--m-tile)] px-(--page-pad) py-4',
        className
      )}
    >
      {children}
    </div>
  )
}

/** A thin rounded bar, 0..100, in the given colour. */
export function Meter({ value, color }: { value: number; color: string }) {
  return (
    <div className="track h-1.5 overflow-hidden rounded-full bg-[var(--m-track)]">
      <div
        className="h-full rounded-full transition-colors duration-200"
        style={{
          width: `${Math.min(100, Math.max(0, value))}%`,
          background: color,
        }}
      />
    </div>
  )
}

/** A dot and a word; `text` replaces the word (the overview's summary). */
export function StatusPill({
  status,
  text,
}: {
  status: Status
  text?: string
}) {
  const { t } = useTranslation()
  return (
    <span className="flex items-center gap-1.5 px-2 text-ui">
      <span
        className="size-2 rounded-full transition-colors duration-200"
        style={{ background: statusColor(status) }}
      />
      {text ?? t(`monitor.status.${status}`)}
    </span>
  )
}
