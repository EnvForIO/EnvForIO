/** Submissions in the Calendars dialog: shown or hidden like a calendar, but
 *  it is the app's own, so there is nothing else to do with it. */
import { useTranslation } from 'react-i18next'
import { SendIcon } from 'lucide-react'
import { useSubmissions } from '@/api/submissions'
import { Switch } from '@/components/ui/switch'
import { tip } from '@/lib/tip'
import { useKept } from './kept'

export function CalendarSwitch() {
  const { t } = useTranslation()
  const { data: all = [] } = useSubmissions()
  const isShown = useKept(state => state.isOnCalendar)
  const show = useKept(state => state.showOnCalendar)
  if (all.length === 0) return null
  return (
    <div className="flex items-center gap-3 py-1.5">
      <SendIcon className="size-3 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-ui font-medium">{t('submissions.title')}</p>
        <p className="truncate text-xs text-muted-foreground">
          {t('submissions.around.calendarNote')}
        </p>
      </div>
      {/* In line with the switches of the calendars, which have a menu. */}
      <Switch
        checked={isShown}
        aria-label={t('calendars.show')}
        {...tip(t('calendars.show'))}
        onCheckedChange={show}
        className="me-11"
      />
    </div>
  )
}
