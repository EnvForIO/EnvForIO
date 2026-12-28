/** The small link on My Day to today's note, for those who use notes. */
import { useTranslation } from 'react-i18next'
import { openDailyNote, useNotesState } from '@/api/notes'
import { formatShortcutForDisplay } from '@/lib/shortcut'
import { tip } from '@/lib/tip'

export function DailyNoteLink() {
  const { t } = useTranslation()
  const { data: state } = useNotesState()
  if (!state?.folder) return null
  return (
    <button
      type="button"
      onClick={() => void openDailyNote()}
      {...tip(
        t('notes.todayHint', {
          keys: formatShortcutForDisplay('CmdOrCtrl+J'),
        })
      )}
      className="ms-auto rounded-sm text-sm text-primary hover:underline"
    >
      {t('notes.today')}
    </button>
  )
}
