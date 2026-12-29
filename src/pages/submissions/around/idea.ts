/**
 * An idea and its paper: where the paper is, what is known of it for a new
 * submission, and which status the idea could have next. The status is only
 * offered; the user sets it.
 */
import { useTranslation } from 'react-i18next'
import { useSubmissions } from '@/api/submissions'
import { useToday } from '@/api/tasks'
import type { Idea, IdeaStatus, Submission } from '@/lib/tauri-bindings'
import { useSubmissionDialog, type SubmissionPrefill } from '../dialog-store'
import { openDates } from '../dates'
import { noticeWhile } from './told'
import { currentOf, whereText } from './turn'

/** Where the papers of an idea are, the one that counts first. */
export function useIdeaSubmissions(ideaId: number): Submission[] {
  const { data: all = [] } = useSubmissions()
  return currentOf(all, s => s.idea?.id === ideaId)
}

/** For the line under an idea's title. A paper turned down says nothing of an
 *  idea that is being worked on again. */
export function useIdeaWhere(idea: Idea): string | undefined {
  const { t } = useTranslation()
  const today = useToday()
  const [last] = useIdeaSubmissions(idea.id)
  const isWorth =
    last && (last.counts || ['Submitted', 'Done'].includes(idea.status))
  return isWorth && today ? whereText(last, today, t) : undefined
}

export const prefillOf = (
  idea: Idea,
  last?: Submission
): SubmissionPrefill => ({
  title: idea.title,
  ideaId: idea.id,
  projectId: idea.projectId,
  // Sent on: to another venue, after the last one.
  ...(last ? { previousId: last.id } : { venue: idea.venue }),
})

/** After the user set an idea to Submitted: asks whether to note where, unless
 *  that is known. */
export function useAskWhere(idea: Idea): () => void {
  const { t } = useTranslation()
  const [last] = useIdeaSubmissions(idea.id)
  return () => {
    if (last?.counts) return
    const isOpen = (all: Submission[]) =>
      !currentOf(all, s => s.idea?.id === idea.id)[0]?.counts
    noticeWhile(isOpen, t('submissions.around.askWhere'), {
      id: `idea-sent-${idea.id}`,
      action: {
        label: t('submissions.around.add'),
        onClick: () =>
          useSubmissionDialog.getState().open(prefillOf(idea, last)),
      },
    })
  }
}

// ---------------------------------------------------------------------------
// The status after it

export interface Offer {
  key: string // to remember it when turned down
  status: 'Submitted' | 'Done' | 'Writing'
  submission: Submission
}

const AFTER_ACCEPTED: IdeaStatus[] = ['Done', 'Dropped']
const AFTER_SENT: IdeaStatus[] = ['Submitted', ...AFTER_ACCEPTED]

/** `current`: as `currentOf` gives them. Neither
 *  Done nor Writing while another one is out. */
export function offerFor(
  status: IdeaStatus,
  current: Submission[]
): Offer | null {
  const offer = (submission: Submission, to: Offer['status']): Offer => ({
    key: `${submission.id} ${to}`,
    status: to,
    submission,
  })
  const counting = current.filter(s => s.counts)
  const [accepted] = counting
  const isAllDone = counting.every(
    s =>
      s.outcome === 'Accepted' &&
      s.needs === null && // the final version is sent
      openDates(s).length === 0 // nor is a form or the registration left
  )
  if (accepted && isAllDone)
    return AFTER_ACCEPTED.includes(status) ? null : offer(accepted, 'Done')
  const out = counting.find(s => s.outcome === null)
  if (out) {
    // Written again for the venue: the user may well have said so.
    const isRevised = out.needs === 'Revise'
    return AFTER_SENT.includes(status) || isRevised
      ? null
      : offer(out, 'Submitted')
  }
  if (accepted) return null
  const [last] = current
  return last?.outcome === 'Rejected' && status === 'Submitted'
    ? offer(last, 'Writing')
    : null
}
