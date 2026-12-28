/** A day that stands alone, as everywhere (`shortDay`), in full on hover. */
import { useToday } from '@/api/tasks'
import { tip } from '@/lib/tip'
import { fullDate, shortDate } from '@/pages/tasks/dates'

export function DayText({
  date,
  className,
}: {
  date: string // 'YYYY-MM-DD'
  className?: string
}) {
  const today = useToday()
  return (
    <span {...tip(fullDate(date))} className={className}>
      {shortDate(date, today)}
    </span>
  )
}
