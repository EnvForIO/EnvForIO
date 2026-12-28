/**
 * Keeping a file as a read-only calendar of its own: its name and color, and
 * whether its events take time off the day. Where an earlier version of the
 * file is a calendar already, its events are replaced and the rest stays.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { useImportCalendar } from '@/api/calendars'
import { ColorPicker } from '@/components/ColorPicker'
import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { isEnter } from '@/lib/keys'
import { notice } from '@/lib/notice'
import type { Calendar, IcsPreview } from '@/lib/tauri-bindings'
import { freeColor } from '@/lib/user-colors'
import { useIcsImport } from '@/store/ics-import-store'
import { useUIStore } from '@/store/ui-store'
import { dayOf } from '../events'

export function AsCalendar({
  preview,
  calendars,
  replaced,
}: {
  preview: IcsPreview
  calendars: Calendar[]
  replaced: Calendar | undefined
}) {
  const { t } = useTranslation()
  const importCalendar = useImportCalendar()
  const next = useIcsImport(state => state.next)
  const [name, setName] = useState(replaced?.name ?? preview.name)
  const [color, setColor] = useState(replaced?.color ?? freeColor(calendars))
  const [isBusy, setIsBusy] = useState(replaced?.isBusy ?? preview.isBusy)
  const canImport = name.trim() !== '' && preview.events > 0

  const keep = () => {
    if (!canImport || importCalendar.isPending) return
    importCalendar.mutate(
      {
        name,
        fileName: preview.fileName || name,
        color,
        isBusy,
        ics: preview.ics,
        replaces: replaced?.id ?? null,
      },
      {
        onSuccess: calendar => {
          next()
          const first = preview.items.find(item => !item.isTodo)?.startMs
          notice(t('import.done', { name: calendar.name }), {
            action: first
              ? {
                  label: t('import.show'),
                  onClick: () =>
                    useUIStore.getState().openCalendarAt(dayOf(first)),
                }
              : undefined,
          })
        },
        onError: e => toast.error(errorText(e)),
      }
    )
  }

  return (
    <div className="flex flex-col gap-5">
      {replaced && (
        <p className="text-ui">
          {t('import.replaces', { name: replaced.name })}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Input
          autoFocus
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => isEnter(e) && keep()}
          aria-label={t('calendars.namePlaceholder')}
          placeholder={t('calendars.namePlaceholder')}
          className="min-w-40 flex-1"
        />
        <ColorPicker value={color} onChange={setColor} />
      </div>
      <label className="flex items-center gap-4">
        <span className="min-w-0 flex-1">
          <span className="block text-ui">{t('calendars.busy')}</span>
          <span className="block text-xs text-muted-foreground">
            {t('calendars.busyHint')}
          </span>
        </span>
        <Switch checked={isBusy} onCheckedChange={setIsBusy} />
      </label>
      <DialogFooter>
        <Button variant="ghost" onClick={next}>
          {t('import.cancel')}
        </Button>
        <Button
          disabled={!canImport}
          loading={importCalendar.isPending}
          onClick={keep}
        >
          {replaced ? t('import.replace') : t('import.keep')}
        </Button>
      </DialogFooter>
    </div>
  )
}
