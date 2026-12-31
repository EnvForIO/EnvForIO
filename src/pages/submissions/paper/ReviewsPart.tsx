/**
 * Reviews and replies: the reviews on the left, the points to answer beside
 * them (under them in a narrow window), the last round first and earlier
 * ones folded. Picking a point shows its passage, and the other way round.
 */
import { useEffect, useEffectEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ClipboardPasteIcon } from 'lucide-react'
import { toast } from 'sonner'
import { errorText } from '@/api/error-text'
import { tellFailed } from '@/api/saves'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Banner } from '@/components/ui/banner'
import { Button } from '@/components/ui/button'
import type { Reviews, Submission } from '@/lib/tauri-bindings'
import { CopyReplies } from './CopyReplies'
import {
  useAddPoints,
  useDeleteTexts,
  useSaveReviews,
  type PointToAdd,
} from '@/api/submission-edits'
import { PasteReviews } from './PasteReviews'
import { Points } from './Points'
import { ReviewCard } from './ReviewCard'
import { replyFieldId, roundsOf, type Round } from './rounds'
import { dropUnsaved, savedReply, unsavedOf } from './unsaved'
import { gap } from '@/i18n/words'

export function ReviewsPart({
  submission: s,
  all,
  isClose,
}: {
  submission: Submission
  isClose: boolean // what is over it can be folded
  all: Reviews
}) {
  const { t } = useTranslation()
  const [isPasting, setIsPasting] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const deleteTexts = useDeleteTexts(s.id)
  const { point: savePoint } = useSaveReviews(s.id)
  const [last, ...earlier] = roundsOf(all)

  // Typed just before EnvForIO was closed.
  const rescue = useEffectEvent(() => {
    for (const kept of unsavedOf(s.id)) {
      const { point, reply } = kept
      const now = all.points.find(p => p.id === point)
      if (!now || now.reply === reply || !kept.over.includes(now.reply))
        dropUnsaved(point)
      else
        void savePoint(point, { reply }).then(
          isSaved => isSaved && savedReply(point, reply)
        )
    }
  })
  useEffect(() => rescue(), [])
  const missing = all.reviews.filter(r => r.text === null)
  const isEmpty = all.reviews.length === 0 && all.points.length === 0
  if (!last) return null
  const done = last.points.filter(p => p.state !== 'ToDo').length

  return (
    <section
      aria-labelledby="submission-reviews"
      className={isClose ? 'mt-4' : 'mt-9'}
    >
      <div className="mb-2 flex min-h-8 flex-wrap items-center gap-x-3">
        <h3 id="submission-reviews" className="mb-0!">
          {t('submissions.review.title')}
        </h3>
        {last.points.length > 0 && (
          <span className="text-ui text-muted-foreground tabular-nums">
            {t('submissions.review.progress', {
              done,
              count: last.points.length,
            })}
          </span>
        )}
        <div className="ms-auto flex gap-1">
          {last.points.length > 0 && <CopyReplies round={last} all={all} />}
          <Button
            size="sm"
            variant="ghost"
            className="-me-2.5"
            onClick={() => setIsPasting(true)}
          >
            <ClipboardPasteIcon />
            {t('submissions.review.paste')}
          </Button>
        </div>
      </div>
      {missing.length > 0 && (
        <Banner
          status="info"
          className="mb-4"
          action={
            <button
              type="button"
              onClick={() => setIsPasting(true)}
              className="shrink-0 rounded-sm text-primary hover:underline"
            >
              {t('submissions.review.pasteAgain')}
            </button>
          }
        >
          {t('submissions.review.missing', { count: missing.length })}
        </Banner>
      )}
      {isEmpty && (
        <p className="mb-3 max-w-168 text-ui text-muted-foreground">
          {t('submissions.review.empty')}
        </p>
      )}
      <RoundBlock
        key={last.round}
        scoreMax={s.scoreMax}
        submissionId={s.id}
        round={last}
        all={all}
      />
      {earlier.map(round => (
        <details key={round.round} className="group mt-6">
          <summary className="w-fit cursor-pointer rounded-sm text-ui text-primary hover:underline">
            {round.round === 0
              ? t('submissions.review.firstRound', {
                  count: round.reviews.length,
                })
              : t('submissions.review.round', {
                  round: round.round,
                  count: round.reviews.length,
                })}
          </summary>
          <div className="mt-3">
            <RoundBlock
              scoreMax={s.scoreMax}
              submissionId={s.id}
              round={round}
              all={all}
            />
          </div>
        </details>
      ))}
      <p className="mt-7 text-xs text-muted-foreground">
        {t('submissions.review.private')}
        {gap()}
        {all.reviews.some(r => r.text) && (
          <button
            type="button"
            onClick={() => setIsDeleting(true)}
            className="rounded-sm text-primary hover:underline"
          >
            {t('submissions.review.deleteTexts')}
          </button>
        )}
      </p>

      <PasteReviews
        submissionId={s.id}
        without={[
          ...all.reviews.filter(r => r.round === s.round && !r.text),
          ...missing.filter(r => r.round !== s.round),
        ]}
        here={all.reviews.filter(r => r.round === s.round).map(r => r.reviewer)}

        scoreMax={s.scoreMax}
        isOpen={isPasting}
        onClose={() => setIsPasting(false)}
      />
      <AlertDialog open={isDeleting} onOpenChange={setIsDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('submissions.review.deleteTextsTitle')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('submissions.review.deleteTextsHint')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('projects.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                deleteTexts.mutate(undefined, {
                  onError: error => toast.error(errorText(error)),
                })
              }
              className="bg-danger text-white hover:bg-danger/90"
            >
              {t('submissions.review.deleteTexts')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}

function RoundBlock({
  submissionId,
  scoreMax,
  round,
  all,
}: {
  submissionId: number
  scoreMax: number | null
  round: Round
  all: Reviews
}) {
  const { t } = useTranslation()
  const [picked, setPicked] = useState<number | null>(null)
  // The point whose passage is being selected again.
  const [marking, setMarking] = useState<number | null>(null)
  const { point: savePoint } = useSaveReviews(submissionId)
  const add = useAddPoints(submissionId)

  const show = (selector: string) =>
    // After the page has it open.
    requestAnimationFrame(() =>
      document.querySelector(selector)?.scrollIntoView({ block: 'nearest' })
    )
  const pickPoint = (id: number | null) => {
    setPicked(id)
    if (id !== null) show(`[data-passage~="${id}"]`)
  }
  const pickPassage = (id: number) => {
    setPicked(id)
    show(`[data-point="${id}"]`)
  }

  const addPoints = (points: PointToAdd[]) =>
    void add.mutateAsync(points).then(({ added, left, error }) => {
      if (left.length > 0) tellFailed(error, () => addPoints(left))
      const [only] = added
      if (!only || points.length > 1) return
      setPicked(only.id)
      requestAnimationFrame(() =>
        document.getElementById(replyFieldId(only.id))?.focus()
      )
    })
  const makePoints = (reviewId: number, quotes: string[]) => {
    const [quote] = quotes
    const same = round.points.find(
      p => p.reviewId === reviewId && p.quote === quote
    )
    // The same words again: that point, not a second one.
    if (same && quotes.length === 1) pickPassage(same.id)
    else addPoints(quotes.map(q => ({ reviewId, title: '', quote: q })))
  }

  const passage = (reviewId: number, quote: string) => {
    const isFor = round.points.some(
      p => p.id === marking && p.reviewId === reviewId
    )
    if (marking === null || !isFor) return makePoints(reviewId, [quote])
    void savePoint(marking, { quote })
    setMarking(null)
  }
  const mark = (id: number) => {
    const review = round.points.find(p => p.id === id)?.reviewId
    setMarking(marking === id ? null : id)
    if (marking !== id) show(`[data-review="${review}"]`)
  }

  const hasNone = all.points.length === 0 && round.reviews.some(r => r.text)
  const points = (
    <>
      {hasNone && (
        <p className="pb-1.5 text-ui leading-8 text-muted-foreground">
          {t('submissions.review.selectHint')}
        </p>
      )}
      <Points
        submissionId={submissionId}
        round={round}
        all={all}
        picked={picked}
        onPick={pickPoint}
        marking={marking}
        onMark={mark}
        onAdd={title => addPoints([{ reviewId: null, title, quote: '' }])}
      />
    </>
  )
  if (round.reviews.length === 0)
    return round.points.length > 0 ? (
      <div className="max-w-168">{points}</div>
    ) : null
  return (
    <div className="grid gap-x-12 gap-y-7 @min-[48rem]:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-8">
        {round.reviews.map(review => (
          <ReviewCard
            key={review.id}
            submissionId={submissionId}
            review={review}
            scoreMax={scoreMax}
            points={round.points.filter(p => p.reviewId === review.id)}
            picked={picked}
            isMarking={round.points.some(
              p => p.id === marking && p.reviewId === review.id
            )}
            onPick={pickPassage}
            onPassage={quote => passage(review.id, quote)}
            onPoints={quotes => makePoints(review.id, quotes)}
          />
        ))}
      </div>
      {/* Stays in sight beside a long review and scrolls for itself. */}
      <div className="-mx-2 min-w-0 px-2 @min-[48rem]:sticky @min-[48rem]:top-2 @min-[48rem]:max-h-[calc(100vh-6rem)] @min-[48rem]:self-start @min-[48rem]:overflow-y-auto @min-[48rem]:-me-5 @min-[48rem]:[scrollbar-gutter:stable]">
        {points}
      </div>
    </div>
  )
}
