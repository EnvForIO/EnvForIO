/**
 * Notes a step of a paper and says so, with Undo: a click may have been on
 * the wrong one. An acceptance stays on the screen for longer, and none of
 * them longer than the step itself (`told.ts`).
 */
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { useNoteSubmission } from '@/api/submissions'
import { useToday } from '@/api/tasks'
import { useUndoAndTell } from '@/hooks/use-undo-toast'
import { formatDate } from '@/lib/day-label'
import type {
  NotedSubmission,
  Step,
  Submission,
  SubmissionDateInput,
} from '@/lib/tauri-bindings'
import { noticeWhile } from '../around/told'
import { kindName } from '../dates'
import { dayInText } from '../words'
import { deedText, lookOn, usualLook, type Deed } from './steps'

const GOOD_NEWS = 60_000 // ms in front of the user

const STEP: Record<Deed, Step> = {
  ReplySent: { type: 'ReplySent' },
  RevisionSent: { type: 'RevisionSent' },
  FinalSent: { type: 'FinalSent' },
  LetRest: { type: 'LetRest' },
  WroteToEditor: { type: 'WroteToEditor' },
  GiveCoauthor: { type: 'Coauthor', hasIt: true },
  TakeBack: { type: 'Coauthor', hasIt: false },
}

/** When to look at the site after it. Null for who does it: the day there is
 *  stays, also one that has come. */
function lookAfter(deed: Deed, s: Submission, today: string): string | null {
  switch (deed) {
    case 'ReplySent':
    case 'RevisionSent':
      return lookOn(usualLook(s, today), today)
    case 'WroteToEditor':
      return lookOn('month', today)
    default:
      return null
  }
}

/** Whether what `step` left behind is still so. A later step is noted later;
 *  one that is deleted leaves the time of the one before it. */
const isStillSo =
  (step: Step, { id, notedAt }: Submission) =>
  (all: Submission[]): boolean => {
    const now = all.find(s => s.id === id)
    if (!now || now.notedAt < notedAt) return false
    if (step.type === 'Accepted') return now.outcome === 'Accepted'
    // Who does it is no news of the venue, and leaves the time as it is.
    return step.type !== 'Coauthor' || now.withCoauthor === step.hasIt
  }

/** A date of the user's own that is saved together with a step. */
export interface WithDate {
  dateId: number | null // null: a new one
  date: SubmissionDateInput
}

export function useNote(s: Submission) {
  const { t } = useTranslation()
  const today = useToday()
  const undo = useUndoAndTell()
  const { mutateAsync, isPending } = useNoteSubmission()

  /** Resolves to null once it is kept, else to why not. */
  const send = async (
    step: Step,
    message: string,
    when: { since?: string | null; lookOn: string | null },
    withDate?: WithDate
  ): Promise<string | null> => {
    let done: NotedSubmission
    try {
      const { since = null, lookOn } = when
      const noted = { step, since, lookOn }
      done = await mutateAsync({ id: s.id, noted, withDate })
    } catch (error) {
      return errorText(error)
    }
    const { submission, undo: undoId } = done
    const isAccepted = step.type === 'Accepted'
    noticeWhile(isStillSo(step, submission), message, {
      id: `noted ${s.id} ${Date.now()}`,
      type: isAccepted ? 'success' : undefined,
      duration: isAccepted ? GOOD_NEWS : undefined,
      description:
        isAccepted && today
          ? step.dueAt === null
            ? s.venue
            : t('submissions.step.finalDue', {
                venue: s.venue,
                name: kindName('SendFinal', s.kind, t),
                day: dayInText(formatDate(new Date(step.dueAt)), today),
              })
          : undefined,
      action:
        undoId === null
          ? undefined
          : { label: t('undo.undo'), onClick: () => undo(undoId) },
    })
    return null
  }

  const deed = (deed: Deed): Promise<string | null> =>
    today
      ? send(STEP[deed], deedText('told', deed, s, t), {
          lookOn: lookAfter(deed, s, today),
        })
      : Promise.resolve(null)

  return {
    isPending,
    send,
    deed,
    /** From a menu or a bar, where there is no field to say it at. */
    did: (what: Deed) =>
      void deed(what).then(problem => problem && toast.error(problem)),
  }
}
