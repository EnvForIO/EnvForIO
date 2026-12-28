/**
 * After a project's deadline has moved: says so, with the phases that went
 * along, and one Undo for all of it.
 */
import { useTranslation } from 'react-i18next'
import { useToday } from '@/api/tasks'
import { useUndoAndTell } from '@/hooks/use-undo-toast'
import { notice } from '@/lib/notice'
import { dateInText } from '@/pages/tasks/dates'

export function useTellMoved() {
  const { t } = useTranslation()
  const today = useToday()
  const undo = useUndoAndTell()
  return (deadline: string | null, count: number, change: number | null) => {
    const text =
      deadline === null
        ? t('projects.deadlineRemoved')
        : count === 0
          ? t('projects.deadlineMoved', { date: dateInText(deadline, today) })
          : t('projects.deadlineMovedWith', {
              date: dateInText(deadline, today),
              count,
            })
    notice(text, {
      action:
        change === null
          ? undefined
          : { label: t('undo.undo'), onClick: () => undo(change) },
    })
  }
}
