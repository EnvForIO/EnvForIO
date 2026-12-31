/**
 * One review: who, the score and how sure they are, then its text. A text
 * that is not on this PC can be pasted again; the score, the points and the
 * replies are still there.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  EllipsisIcon,
  ListOrderedIcon,
  PencilIcon,
  Trash2Icon,
} from 'lucide-react'
import { PAGE_TEXT } from '@/components/quiet-control'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useDeleteAndOfferUndo } from '@/hooks/use-undo-toast'
import type { Review, ReviewPoint } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { isMeta, useDeleteReview, useSaveReviews } from '@/api/submission-edits'
import { numberedItems, withoutNumber } from './numbered'
import { NumberedDialog } from './NumberedDialog'
import { isAbove } from './numbers'
import { NumbersFact } from './NumbersFact'
import { ReviewText } from './ReviewText'
import { SavedText } from './SavedText'
import { Score } from './Scores'
import { gap } from '@/i18n/words'

export function ReviewCard({
  submissionId,
  review,
  scoreMax,
  points,
  picked,
  isMarking,
  onPick,
  onPassage,
  onPoints,
}: {
  submissionId: number
  review: Review
  scoreMax: number | null
  points: ReviewPoint[] // about this review
  picked: number | null
  isMarking: boolean
  onPick: (point: number) => void
  onPassage: (quote: string) => void // selected in the text
  onPoints: (quotes: string[]) => void
}) {
  const { t } = useTranslation()
  const save = useSaveReviews(submissionId)
  const remove = useDeleteReview(submissionId)
  const offerUndo = useDeleteAndOfferUndo()
  const [isWriting, setIsWriting] = useState(false)
  const [isPicking, setIsPicking] = useState(false)
  const { id, reviewer, confidence, confidenceMax, text } = review
  // What the reviewer praises needs no answer. The rest is offered until all
  // of it is a point, whoever made that and however long its passage is.
  const quotes = points.flatMap(p => (p.quote ? [withoutNumber(p.quote)] : []))
  const items = numberedItems(text ?? '').flatMap(item =>
    item.isPraise ||
    quotes.some(q => item.text.includes(q) || q.includes(item.text))
      ? []
      : [item.text]
  )

  return (
    <article
      aria-label={reviewer}
      data-review={id}
      className={cn('scroll-mt-2', isMeta(review) && 'mt-2')}
    >
      <div className="flex min-h-8 flex-wrap items-center gap-x-3">
        <SavedText
          isLine
          saved={reviewer}
          onSave={async name =>
            name.trim() === '' ? true : save.review(id, { reviewer: name })
          }
          aria-label={t('submissions.review.reviewer')}
          className={cn(
            PAGE_TEXT,
            'min-h-7 w-auto max-w-60 min-w-20 py-0.5 font-medium'
          )}
        />
        <span className="ms-2 shrink-0 text-ui">
          <Score
            review={review}
            max={scoreMax}
            onScore={(of, score) => void save.review(of, { score })}
          />
        </span>
        <NumbersFact
          label={t('submissions.review.changeConfidence', { reviewer })}
          fields={[
            { label: t('submissions.review.confidence'), value: confidence },
            { label: t('submissions.paper.max'), value: confidenceMax },
          ]}
          check={([of = null, max = null]) =>
            isAbove(of, max) ? t('submissions.paper.aboveMax', { max }) : null
          }
          onSave={([of = null, max = null]) =>
            void save.review(id, { confidence: [of, max] })
          }
          className="truncate text-xs text-muted-foreground"
        >
          {confidence === null
            ? t('submissions.review.addConfidence')
            : confidenceMax === null
              ? t('submissions.review.confidenceIs', { confidence })
              : t('submissions.review.confidenceOf', {
                  confidence,
                  max: confidenceMax,
                })}
        </NumbersFact>
        <SavedText
          isLine
          saved={review.recommendation}
          onSave={recommendation => save.review(id, { recommendation })}
          placeholder={t('submissions.review.addRecommendation')}
          aria-label={t('submissions.review.recommendationOf', { reviewer })}
          className={cn(
            PAGE_TEXT,
            'mx-0 min-h-7 w-auto max-w-56 min-w-0 px-1 py-1 text-xs! text-muted-foreground'
          )}
        />
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              size="icon-sm"
              variant="ghost"
              className="ms-auto -me-2"
              aria-label={t('submissions.review.more', { reviewer })}
              title={t('submissions.review.more', { reviewer })}
            >
              <EllipsisIcon className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {items.length > 0 && (
              <DropdownMenuItem onSelect={() => setIsPicking(true)}>
                <ListOrderedIcon />
                {t('submissions.review.numberedMenu')}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={() => setIsWriting(true)}>
              <PencilIcon />
              {t(
                !text
                  ? 'submissions.review.pasteText'
                  : 'submissions.review.editText'
              )}
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => offerUndo(reviewer, remove.mutateAsync(id))}
            >
              <Trash2Icon />
              {t('submissions.review.delete')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {isMeta(review) && (
        <p className="text-xs text-muted-foreground">
          {t('submissions.review.metaHint')}
        </p>
      )}
      {isWriting ? (
        <div className="mt-1 flex flex-col items-start gap-2">
          <SavedText
            autoFocus
            saved={text ?? ''}
            onSave={async to =>
              to.trim() === '' ? true : save.review(id, { text: to })
            }
            placeholder={t('submissions.review.textPlaceholder')}
            aria-label={t('submissions.review.text')}
            className="max-h-[70vh] min-h-40 text-ui/6"
          />
          <Button
            size="sm"
            variant="outline"
            onClick={() => setIsWriting(false)}
          >
            {t('submissions.review.textDone')}
          </Button>
        </div>
      ) : text === null || text === '' ? (
        <p className="text-ui text-muted-foreground">
          {t(
            text === null
              ? 'submissions.review.noText'
              : 'submissions.review.onlyScore'
          )}
          {gap()}
          <button
            type="button"
            onClick={() => setIsWriting(true)}
            className="rounded-sm text-primary hover:underline"
          >
            {t('submissions.review.pasteText')}
          </button>
        </p>
      ) : (
        <ReviewText
          text={text}
          points={points}
          picked={picked}
          isMarking={isMarking}
          onPick={onPick}
          onPoint={onPassage}
        />
      )}
      {!isWriting && items.length > 0 && (
        <button
          type="button"
          onClick={() => setIsPicking(true)}
          className="mt-2 rounded-sm text-ui text-primary hover:underline"
        >
          {t('submissions.review.numbered', { count: items.length })}
        </button>
      )}
      {isPicking && (
        <NumberedDialog
          items={items}
          onClose={() => setIsPicking(false)}
          onAdd={onPoints}
        />
      )}
    </article>
  )
}
