/**
 * Preferences > Planning: hours available for project work on each weekday.
 * Empty = no limit (still a work day); 0 = rest day. The safety line uses this.
 */
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { useSetWeekdayCapacity, useWeekCapacity } from '@/api/plans'
import { FieldInput } from '@/components/FieldInput'
import { useDraft } from '@/hooks/use-draft'
import { checkHours } from '@/lib/checks'
import { hoursText, readHours } from '@/lib/read-minutes'
import { SettingsSection } from '../shared/SettingsComponents'
import { PlanningOptions } from './PlanningOptions'
import { WEEK, weekdayName } from '@/lib/day-label'

const asText = (minutes: number | null) =>
  minutes === null ? '' : hoursText(minutes)

function HoursInput({
  weekday,
  minutes,
}: {
  weekday: number
  minutes: number | null
}) {
  const { t } = useTranslation()
  const setCapacity = useSetWeekdayCapacity()
  const hours = useDraft(
    asText(minutes),
    text =>
      setCapacity.mutateAsync({ weekday, minutes: readHours(text) }).then(
        () => true,
        error => {
          toast.error(errorText(error))
          return false
        }
      ),
    checkHours
  )

  return (
    <FieldInput
      field={hours}
      aria-label={weekdayName(WEEK[weekday] ?? 'mon', 'long')}
      placeholder={t('preferences.planning.noLimit')}
      className="px-0.5 text-center placeholder:text-xs"
      noteClassName="absolute start-0 top-full pt-1"
    />
  )
}

export function PlanningPane() {
  const { t } = useTranslation()
  const { data: week } = useWeekCapacity()
  if (!week) return null

  return (
    <div className="flex flex-col gap-8">
      <SettingsSection title={t('preferences.planning.availableTime')}>
        <p className="pb-1 text-xs text-muted-foreground">
          {t('preferences.planning.availableTimeDescription')}
        </p>
        {/* The line under it says what is wrong with one of them: a field is
            too narrow for its own. */}
        <div className="relative grid grid-cols-7 gap-2 pt-2">
          {WEEK.map((day, i) => (
            <div key={day} className="flex min-w-0 flex-col items-center gap-1">
              <span className="text-xs text-muted-foreground">
                {weekdayName(day)}
              </span>
              <HoursInput weekday={i} minutes={week[i] ?? null} />
            </div>
          ))}
        </div>
      </SettingsSection>

      <PlanningOptions />
    </div>
  )
}
