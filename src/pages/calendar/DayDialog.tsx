/**
 * Everything about one calendar day: add a task scheduled on it, write its
 * note, and set its available time (empty = the weekday's usual time).
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSetDayNote, useSetDayOverride } from '@/api/calendar'
import { useCreateDayTask } from '@/api/tasks'
import { DayText } from '@/components/DayText'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { checkHours } from '@/lib/checks'
import { hoursText, readHours } from '@/lib/read-minutes'
import { isEnter } from '@/lib/keys'
import { cn } from '@/lib/utils'

interface Props {
  date: string
  note: string | undefined
  override: number | undefined
  onClose: () => void
}

export function DayDialog({ date, note, override, onClose }: Props) {
  const { t } = useTranslation()
  const createTask = useCreateDayTask()
  const setNote = useSetDayNote()
  const setOverride = useSetDayOverride()
  const [title, setTitle] = useState('')
  const [text, setText] = useState(note ?? '')
  const [hours, setHours] = useState(
    override === undefined ? '' : hoursText(override)
  )

  const hoursValid = checkHours(hours) === null

  const save = () => {
    if (title.trim() !== '') createTask.mutate({ title, date })
    if (text !== (note ?? '')) setNote.mutate({ date, text })
    const minutes = readHours(hours)
    if (minutes !== (override ?? null)) setOverride.mutate({ date, minutes })
    onClose()
  }

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            <DayText date={date} />
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <Label>{t('calendar.newTask')}</Label>
            <Input
              autoFocus
              value={title}
              onChange={e => setTitle(e.target.value)}
              onKeyDown={e => isEnter(e) && hoursValid && save()}
              placeholder={t('tasks.addPlaceholder')}
            />
          </div>
          <div className="grid gap-1.5">
            <Label>{t('calendar.note')}</Label>
            <Textarea value={text} onChange={e => setText(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label>{t('calendar.availableHours')}</Label>
            <Input
              value={hours}
              onChange={e => setHours(e.target.value)}
              placeholder={t('calendar.usualHours')}
              aria-invalid={!hoursValid || undefined}
              className="w-32"
            />
            <p
              className={cn(
                'text-xs',
                hoursValid ? 'text-muted-foreground' : 'text-destructive'
              )}
            >
              {t(hoursValid ? 'calendar.availableHoursHint' : 'field.badHours')}
            </p>
          </div>
        </div>
        <DialogFooter>
          <Button onClick={save} disabled={!hoursValid}>
            {t('calendar.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
