/** A day that is typed, "Feb 15", or picked in a calendar; under it what was
 *  read. Empty means that it is not known. */
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarIcon } from 'lucide-react'
import { FieldNote } from '@/components/FieldNote'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatDate, fullDay, parseDate } from '@/lib/day-label'
import { readDay } from '@/lib/read-day'
import { dayTyped, exampleDay } from '../due'

export function DayField({
  label,
  text,
  today,
  isAsked,
  autoFocus,
  onChange,
}: {
  label: string
  text: string
  today: string
  isAsked: boolean // it was to be saved: say what is wrong
  autoFocus?: boolean
  onChange: (text: string) => void
}) {
  const { t } = useTranslation()
  const id = useId()
  const day = readDay(text, today)
  const isWrong = isAsked && text.trim() !== '' && day === null
  const example = exampleDay(today)
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          autoFocus={autoFocus}
          value={text}
          onChange={e => onChange(e.target.value)}
          placeholder={t('submissions.paper.dayExample', { day: example })}
          aria-invalid={isWrong || undefined}
          aria-describedby={`${id}-note`}
          className="pe-10 tabular-nums"
        />
        <DatePicker
          value={day === null ? undefined : parseDate(day)}
          onChange={d => onChange(d ? dayTyped(formatDate(d), today) : '')}
        >
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={t('submissions.due.pickDay')}
            title={t('submissions.due.pickDay')}
            className="absolute end-0.5 top-0.5 text-muted-foreground"
          >
            <CalendarIcon />
          </Button>
        </DatePicker>
      </div>
      <FieldNote id={`${id}-note`} isWrong={isWrong} className="min-h-4">
        {day !== null
          ? fullDay(parseDate(day))
          : isWrong && t('submissions.paper.badDay', { day: example })}
      </FieldNote>
    </div>
  )
}
