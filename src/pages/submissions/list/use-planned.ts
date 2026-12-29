/** Plans a paper that was turned down for its next venue: project, idea and
 *  history in one change, which the message takes back. */
import { useTranslation } from 'react-i18next'
import { usePlanNextVenue } from '@/api/submissions'
import { useUndoAndTell } from '@/hooks/use-undo-toast'
import type { NextVenue, Submission } from '@/lib/tauri-bindings'
import { noticeWhile } from '../around/told'

export interface Planner {
  /** Resolves to whether it is planned; `error` says why not. */
  plan: (next: NextVenue) => Promise<boolean>
  isPending: boolean
  error: unknown
}

export function usePlanned(s: Submission): Planner {
  const { t } = useTranslation()
  const undo = useUndoAndTell()
  const { mutateAsync, isPending, error } = usePlanNextVenue()
  const plan = async (next: NextVenue) => {
    let planned
    try {
      planned = await mutateAsync({ id: s.id, next })
    } catch {
      return false
    }
    const { venue, projectId, undo: change } = planned
    noticeWhile(
      all =>
        all.some(({ id, plannedFor }) => id === s.id && plannedFor === venue),
      t('submissions.list.plannedFor', { venue }),
      {
        id: `planned ${s.id} ${projectId}`,
        description: s.title,
        action:
          change === null
            ? undefined
            : { label: t('undo.undo'), onClick: () => undo(change) },
      }
    )
    return true
  }
  return { plan, isPending, error }
}
