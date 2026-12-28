/**
 * One calendar file before anything of it is kept: what is in it and what
 * could not be read, and then either all of it as a calendar or picked
 * events as tasks.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { errorText } from '@/api/error-text'
import { useCalendars, useIcsPreview } from '@/api/calendars'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Segmented } from '@/components/ui/segmented'
import { Spinner } from '@/components/ui/spinner'
import type { Calendar, IcsPreview } from '@/lib/tauri-bindings'
import { useIcsImport, type IcsOffer } from '@/store/ics-import-store'
import { AsCalendar } from './AsCalendar'
import { AsTasks } from './AsTasks'
import { FileFacts } from './FileFacts'

export function ImportDialog({ offer }: { offer: IcsOffer }) {
  const { t } = useTranslation()
  const { data: preview, error } = useIcsPreview(offer.id, offer.source)
  const { data: calendars } = useCalendars()
  const next = useIcsImport(state => state.next)
  const waiting = useIcsImport(state => state.waiting.length)

  return (
    <Dialog open onOpenChange={open => !open && next()}>
      <DialogContent
        className="max-h-[calc(100vh-3rem)] grid-rows-[auto_minmax(0,1fr)] outline-none sm:max-w-[38rem]"
        // Not to the close button: Enter would throw the file away.
        onOpenAutoFocus={e => {
          e.preventDefault()
          if (e.currentTarget instanceof HTMLElement) e.currentTarget.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle className="truncate">
            {preview?.fileName || t('import.title')}
          </DialogTitle>
          <DialogDescription>
            {error
              ? null
              : waiting > 1
                ? t('import.more', { count: waiting - 1 })
                : t('import.description')}
          </DialogDescription>
        </DialogHeader>
        {preview && calendars ? (
          <Choice
            preview={preview}
            calendars={calendars}
            into={offer.into ?? preview.replaces}
          />
        ) : error ? (
          <div className="flex flex-col gap-4">
            <p className="text-ui text-destructive">{errorText(error)}</p>
            <DialogFooter>
              <Button autoFocus onClick={next}>
                {t('import.close')}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-ui text-muted-foreground">
            <Spinner className="size-4" />
            {t('import.reading')}
          </p>
        )}
      </DialogContent>
    </Dialog>
  )
}

type Way = 'calendar' | 'tasks'

function Choice({
  preview,
  calendars,
  into,
}: {
  preview: IcsPreview
  calendars: Calendar[]
  into: number | null
}) {
  const { t } = useTranslation()
  // A list of to-dos has nothing for a calendar.
  const isOnlyTodos = preview.events === 0 && preview.items.length > 0
  const [way, setWay] = useState<Way>(isOnlyTodos ? 'tasks' : 'calendar')
  return (
    <div className="flex min-h-0 flex-col gap-5">
      <FileFacts preview={preview} hasNext={way === 'calendar'} />
      {!isOnlyTodos && (
        <Segmented
          className="self-start"
          label={t('import.way')}
          value={way}
          options={(['calendar', 'tasks'] as const).map(value => ({
            value,
            label: t(`import.as.${value}`),
          }))}
          onChange={setWay}
        />
      )}
      {way === 'calendar' ? (
        <AsCalendar
          preview={preview}
          calendars={calendars}
          replaced={calendars.find(c => c.id === into)}
        />
      ) : (
        <AsTasks preview={preview} />
      )}
    </div>
  )
}
