/**
 * Adding a calendar: one field that takes a link, the path of an .ics file or
 * the text of one, and a button that asks for files. A link asks for a name
 * and a color; a file is looked at first (`import/ImportDialog`).
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { askForIcsFiles, useAddCalendar, useCalendars } from '@/api/calendars'
import { errorText } from '@/api/error-text'
import { ColorPicker } from '@/components/ColorPicker'
import { FieldInput } from '@/components/FieldInput'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useField } from '@/hooks/use-field'
import { checkCalendar, isWebLink } from '@/lib/checks'
import { isEnter } from '@/lib/keys'
import type { IcsSource } from '@/lib/tauri-bindings'
import { freeColor } from '@/lib/user-colors'
import { useIcsImport } from '@/store/ics-import-store'

export function AddCalendar({ onImport }: { onImport: () => void }) {
  const { t } = useTranslation()
  const add = useAddCalendar()
  const offer = useIcsImport(state => state.offer)
  const [name, setName] = useState('')
  const [from, setFrom] = useState('')
  const { data: calendars = [] } = useCalendars()
  const [picked, setPicked] = useState<string | null>(null)
  const color = picked ?? freeColor(calendars)
  const field = useField(from, setFrom, checkCalendar)
  const isLink = isWebLink(from)

  const look = (sources: IcsSource[]) => {
    if (sources.length === 0) return
    setFrom('')
    offer(sources)
    onImport()
  }

  const lookAtPath = () => {
    if (from.trim() !== '' && field.commit())
      look([{ type: 'Path', path: from }])
  }

  const subscribe = () => {
    if (name.trim() === '' || !field.commit()) return
    add.mutate(
      { name, url: from, color },
      {
        onSuccess: list => {
          const added = list.find(c => c.name === name.trim())
          if (added?.error) toast.error(errorText(added.error))
          setName('')
          setFrom('')
          setPicked(null)
        },
        onError: e => toast.error(errorText(e)),
      }
    )
  }

  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-ui font-medium">{t('calendars.add')}</h3>
      <div className="flex items-start gap-2">
        <FieldInput
          field={field}
          aria-label={t('calendars.urlPlaceholder')}
          placeholder={t('calendars.urlPlaceholder')}
          onKeyDown={e => {
            if (isLink || !isEnter(e)) return
            // Else the same key press closes the dialog that opens now.
            e.preventDefault()
            lookAtPath()
          }}
          onPaste={e => {
            const text = e.clipboardData.getData('text')
            if (!/BEGIN:(VCALENDAR|VEVENT)/i.test(text)) return
            // A field of one line would lose the line breaks.
            e.preventDefault()
            look([{ type: 'Text', text }])
          }}
        />
        <Button
          variant="secondary"
          onClick={() => void askForIcsFiles().then(look)}
        >
          {t('calendars.importFile')}
        </Button>
      </div>
      {isLink ? (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={name}
            onChange={e => setName(e.target.value)}
            onKeyDown={e => isEnter(e) && subscribe()}
            aria-label={t('calendars.namePlaceholder')}
            placeholder={t('calendars.namePlaceholder')}
            className="min-w-28 flex-1"
          />
          <ColorPicker value={color} onChange={setPicked} />
          <Button
            disabled={name.trim() === ''}
            loading={add.isPending}
            onClick={subscribe}
          >
            {t('calendars.subscribe')}
          </Button>
        </div>
      ) : (
        <div className="flex items-start gap-4">
          <p className="min-w-0 flex-1 text-xs text-muted-foreground">
            {t('calendars.addHint')}
          </p>
          {from.trim() !== '' && (
            <Button onClick={lookAtPath}>{t('calendars.look')}</Button>
          )}
        </div>
      )}
    </section>
  )
}
