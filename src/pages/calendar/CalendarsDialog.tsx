/**
 * The calendars from outside, read-only: ICS subscriptions, downloaded when
 * EnvForIO starts and every hour, and imported .ics files. Each with its
 * color and state, and whether it shows; the rest is in its menu. Below, one
 * field adds another. Links stay on this machine.
 */
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { useCalendars, useRefreshCalendars } from '@/api/calendars'
import { errorText } from '@/api/error-text'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { CalendarSwitch } from '@/pages/submissions/around/CalendarSwitch'
import { AddCalendar } from './AddCalendar'
import { CalendarRow } from './CalendarRow'

export function CalendarsDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation()
  const { data: calendars = [] } = useCalendars()
  const refresh = useRefreshCalendars()
  const close = () => onOpenChange(false)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[calc(100vh-3rem)] gap-6 overflow-y-auto pe-[0.875rem] [scrollbar-gutter:stable]"
        // Undo of a removed calendar is in a message over the dialog.
        onInteractOutside={e => {
          const { target } = e.detail.originalEvent
          if (
            target instanceof Element &&
            target.closest('[data-sonner-toast]')
          )
            e.preventDefault()
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('calendars.title')}</DialogTitle>
          <DialogDescription>{t('calendars.description')}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-1 empty:hidden">
          <CalendarSwitch />
          {calendars.map(calendar => (
            <CalendarRow
              key={calendar.id}
              calendar={calendar}
              onImport={close}
            />
          ))}
          {calendars.some(c => c.fileName === null) && (
            <Button
              variant="ghost"
              size="sm"
              className="-ms-3 self-start"
              loading={refresh.isPending}
              onClick={() =>
                refresh.mutate(undefined, {
                  onError: e => toast.error(errorText(e)),
                })
              }
            >
              {t('calendars.refresh')}
            </Button>
          )}
        </div>

        <AddCalendar onImport={close} />
      </DialogContent>
    </Dialog>
  )
}
