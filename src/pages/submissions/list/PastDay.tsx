/** A date field, on days as the database writes them, for one that has been. */
import { DatePicker } from '@/components/ui/date-picker'
import { formatDate, parseDate } from '@/lib/day-label'

export function PastDay({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string | null
  onChange: (day: string) => void
  placeholder?: string
  className?: string
}) {
  return (
    <DatePicker
      past
      value={value ? parseDate(value) : undefined}
      onChange={d => d && onChange(formatDate(d))}
      placeholder={placeholder}
      className={className}
    />
  )
}
