/**
 * One calendar from outside in the Calendars dialog: its color, name and
 * state, the switch that shows it, and a menu for the rest. Removing it can
 * be undone, as the file it came from may be gone.
 */
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { EllipsisIcon } from 'lucide-react'
import { toast } from 'sonner'
import {
  askForIcsFiles,
  useRemoveCalendar,
  useUpdateCalendar,
} from '@/api/calendars'
import { errorText } from '@/api/error-text'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Switch } from '@/components/ui/switch'
import { useUndoAndTell } from '@/hooks/use-undo-toast'
import { notice } from '@/lib/notice'
import type { Calendar } from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { dayAndTime, inText } from '@/lib/day-label'
import { useIcsImport } from '@/store/ics-import-store'
import { inRow } from '@/i18n/words'

function stateOf(c: Calendar, t: TFunction): string {
  if (c.error) return t('calendars.failed', { error: errorText(c.error) })
  if (!c.fetchedAt) return t('calendars.notYet')
  const at = inText(dayAndTime(Date.parse(c.fetchedAt)))
  const said =
    c.fileName === null
      ? t('calendars.updated', {
          count: c.eventCount,
          time: at,
        })
      : t('calendars.from', { file: c.fileName, day: at })
  return inRow(said, c.isBusy && t('calendars.isBusy'))
}

export function CalendarRow({
  calendar: c,
  onImport,
}: {
  calendar: Calendar
  onImport: () => void // a file is looked at now
}) {
  const { t } = useTranslation()
  const update = useUpdateCalendar()
  const remove = useRemoveCalendar()
  const undo = useUndoAndTell()
  const isFile = c.fileName !== null
  const offer = useIcsImport(s => s.offer)
  const change = (what: Partial<Calendar>) =>
    update.mutate(
      { ...c, ...what },
      { onError: e => toast.error(errorText(e)) }
    )
  const takeOff = () =>
    void remove.mutateAsync(c.id).then(
      done =>
        notice(
          t(isFile ? 'undo.deleted' : 'calendars.removed', { title: c.name }),
          { action: { label: t('undo.undo'), onClick: () => undo(done) } }
        ),
      e => toast.error(errorText(e))
    )
  const importAgain = async () => {
    const [file] = await askForIcsFiles()
    if (!file) return
    offer([file], c.id)
    onImport()
  }

  return (
    <div className="flex items-center gap-3 py-1.5">
      <span
        className="size-3 shrink-0 rounded-full"
        style={{ background: c.color }}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-ui font-medium">{c.name}</p>
        <p
          className={cn(
            'truncate text-xs',
            c.error ? 'text-destructive' : 'text-muted-foreground'
          )}
          {...tip(c.error ? errorText(c.error) : c.url || stateOf(c, t))}
        >
          {stateOf(c, t)}
        </p>
      </div>
      <Switch
        checked={c.isVisible}
        aria-label={t('calendars.show')}
        {...tip(t('calendars.show'))}
        onCheckedChange={isVisible => change({ isVisible })}
      />
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button size="icon-sm" variant="ghost" title={t('calendars.menu')}>
            <EllipsisIcon className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuCheckboxItem
            checked={c.isBusy}
            onCheckedChange={isBusy => change({ isBusy })}
          >
            {t('calendars.busy')}
          </DropdownMenuCheckboxItem>
          {isFile && (
            <DropdownMenuItem onSelect={() => void importAgain()}>
              {t('calendars.importAgain')}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={takeOff}>
            {t(isFile ? 'calendars.delete' : 'calendars.remove')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
