/**
 * The page of one submission: the title, its facts, where it is and what is
 * needed now; then scores, dates and history; then the reviews and what the
 * user replies. Everything on it is noted by the user.
 */
import { useLayoutEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { isNotFound } from '@/api/error-text'
import { FitScrollArea } from '@/components/FitScrollArea'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty'
import type { Reviews, Submission } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import {
  useSubmission,
  useReviewsAndPoints,
  useSaveFact,
} from '@/api/submission-edits'
import { useSubmissionList } from '../list/list-store'
import { About } from './About'
import { Facts } from './Facts'
import { Head } from './Head'
import { NeedBar } from './NeedBar'
import { ReviewsPart } from './ReviewsPart'
import { lastRound, roundsOf } from './rounds'

export function SubmissionPage({ id }: { id: number }) {
  const { t } = useTranslation()
  const { data: submission, error } = useSubmission(id)
  const { data: reviews, error: reviewsError } = useReviewsAndPoints(id)
  const openSubmission = useUIStore(state => state.openSubmission)

  // Before the list is there, which then gives this paper's line the focus.
  useLayoutEffect(
    () => () => {
      const { page, submissionId } = useUIStore.getState()
      const isBack = page === 'submissions' && submissionId === null
      useSubmissionList.getState().leaveAt({ backFrom: isBack ? id : null })
    },
    [id]
  )

  // Also when it was on the page a moment ago: it has been deleted.
  if (isNotFound(error) || (error && !submission) || (reviewsError && !reviews))
    return (
      <div className="pane relative">
        <EmptyState
          title={t(
            isNotFound(error)
              ? 'submissions.paper.gone'
              : 'submissions.paper.unread'
          )}
        >
          <Button size="sm" onClick={() => openSubmission(null)}>
            {t('submissions.paper.all')}
          </Button>
        </EmptyState>
      </div>
    )
  return (
    <div className="pane flex h-full flex-col">
      {submission && reviews && (
        <Page submission={submission} reviews={reviews} />
      )}
    </div>
  )
}

function Page({
  submission: s,
  reviews,
}: {
  submission: Submission
  reviews: Reviews
}) {
  const save = useSaveFact(s.id)
  // The reviews are being answered: what is over them can be folded.
  const isClose =
    (s.needs === 'Reply' || s.needs === 'Revise') && reviews.reviews.length > 0

  return (
    <FitScrollArea className="min-h-0 flex-1">
      <div className="page-pad">
        <div className="page-measure item-page @container pb-10">
          <Head submission={s} onSave={save} />
          <Facts submission={s} onSave={save} />
          <NeedBar submission={s} onSave={save} />
          <About
            submission={s}
            reviews={lastRound(reviews.reviews)}
            earlier={roundsOf(reviews).slice(1)}
            canFold={isClose}
            onSave={save}
          />
          <ReviewsPart submission={s} all={reviews} isClose={isClose} />
        </div>
      </div>
    </FitScrollArea>
  )
}
