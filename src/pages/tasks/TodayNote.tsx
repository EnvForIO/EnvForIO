/**
 * "A line for today" at the top of My Day: today's day note, edited in place.
 * It is the same note the calendar shows for today, and today's file in Notes
 * starts with it (`openDailyNote`).
 */
import { useTranslation } from 'react-i18next'
import { useDayNotes, useSetDayNote } from '@/api/calendar'
import { useDraft } from '@/hooks/use-draft'
import { isEnter } from '@/lib/keys'

export function TodayNote({ today }: { today: string }) {
  const { data: notes } = useDayNotes(today, today)
  if (notes === undefined) return null
  // Keyed by the day: what is typed at midnight stays with its own.
  return <NoteInput key={today} today={today} saved={notes[0]?.text ?? ''} />
}

function NoteInput({ today, saved }: { today: string; saved: string }) {
  const { t } = useTranslation()
  const setNote = useSetDayNote()
  const line = useDraft(saved, text =>
    setNote.mutateAsync({ date: today, text }).then(
      () => true,
      () => false // what was typed stays in the field
    )
  )

  return (
    <input
      value={line.value}
      onChange={e => line.change(e.target.value)}
      onBlur={line.commit}
      onKeyDown={e => isEnter(e) && e.currentTarget.blur()}
      placeholder={t('tasks.todayNotePlaceholder')}
      aria-label={t('tasks.todayNoteLabel')}
      className="min-w-0 flex-1 truncate rounded-sm bg-transparent text-ui outline-none placeholder:text-muted-foreground"
    />
  )
}
