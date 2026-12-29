/**
 * "Paste reviews": a text as copied from the site or an email, then what was
 * read out of it, to check before anything is kept. When it was cut wrongly
 * it can be kept as one, or split at the cursor. Closing keeps all that was
 * typed. "Keep" says what is missing and goes there.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { errorText } from '@/api/error-text'
import { FieldNote } from '@/components/FieldNote'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { useKeptText } from '@/hooks/use-kept-text'
import type { Review, ReviewDraft } from '@/lib/tauri-bindings'
import { readPasted, useKeepPasted } from '@/api/submission-edits'
import { useOfferUndo } from '@/hooks/use-undo-toast'
import {
  changesOf,
  EMPTY,
  fieldId,
  problemOf,
  toReview,
  type Draft,
} from './draft-review'
import { DraftFields } from './DraftFields'
import { matchTexts } from './match-texts'

export function PasteReviews({
  submissionId,
  without,
  here,
  scoreMax,
  isOpen,
  onClose,
}: {
  submissionId: number
  without: Review[] // reviews without a text
  here: string[] // the reviewers this round has already
  scoreMax: number | null // the highest score, where it is known
  isOpen: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [text, setText] = useKeptText(`reviews ${submissionId}`)
  const [drafts, setDrafts] = useState<Draft[] | null>(null)
  const [isReading, setIsReading] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const keep = useKeepPasted(submissionId)
  const offerUndo = useOfferUndo()

  const [isAsked, setIsAsked] = useState(false) // for what is missing

  /** Better a name to change than none: a text alone is "Reviews". */
  const nameFor = (i: number, count: number) =>
    count === 1
      ? t('submissions.review.unnamed')
      : t('submissions.review.reviewerNumber', { number: here.length + i + 1 })
  const show = (read: ReviewDraft[]) => {
    setIsAsked(false)
    const targets = matchTexts(read, without)
    const typed = (n: number | null) => (n === null ? '' : String(n))
    setDrafts(
      read.map((r, i) => ({
        key: i,
        reviewer: r.reviewer || nameFor(i, read.length),
        named: r.reviewer.trim(),
        isMeta: r.isMeta,
        recommendation: r.recommendation,
        text: r.text,
        score: typed(r.score),
        scoreMax: typed(r.scoreMax ?? scoreMax),
        confidence: typed(r.confidence),
        confidenceMax: typed(r.confidenceMax),
        target: targets[i] ?? null,
      }))
    )
  }
  const asOne = () =>
    show([
      {
        reviewer: '',
        recommendation: '',
        text: text.trim(),
        score: null,
        scoreMax: null,
        confidence: null,
        confidenceMax: null,
        isMeta: false,
      },
    ])
  const read = async () => {
    setIsReading(true)
    setProblem(null)
    try {
      const found = await readPasted(text)
      setIsReading(false)
      if (found.length === 0) asOne()
      else show(found)
    } catch (error) {
      setProblem(errorText(error))
      setIsReading(false)
    }
  }

  const change = (key: number, to: Partial<Draft>) =>
    setDrafts(
      now => now?.map(d => (d.key === key ? { ...d, ...to } : d)) ?? null
    )
  /** What is after `at` becomes a review of its own. */
  const split = (key: number, at: number) =>
    setDrafts(
      now =>
        now?.flatMap(d => {
          if (d.key !== key) return [d]
          const taken = now.map(x => x.target)
          const [target = null] = matchTexts(
            [{ reviewer: '', score: null, isMeta: false }],
            without.filter(r => !taken.includes(r.id))
          )
          const rest: Draft = {
            ...EMPTY,
            target,
            key: Math.max(...now.map(x => x.key)) + 1,
            reviewer: t('submissions.review.reviewerNumber', {
              number: here.length + now.length + 1,
            }),
            text: d.text.slice(at).trim(),
          }
          // "Reviews" was the name of all of it.
          const reviewer =
            d.reviewer === t('submissions.review.unnamed')
              ? t('submissions.review.reviewerNumber', {
                  number: here.length + 1,
                })
              : d.reviewer
          return [{ ...d, reviewer, text: d.text.slice(0, at).trim() }, rest]
        }) ?? null
    )
  const targets = drafts?.flatMap(d => d.target ?? []) ?? []
  const isTwice = new Set(targets).size < targets.length
  const submit = () => {
    if (drafts === null || isTwice) return
    const first = drafts.find(d => problemOf(d, scoreMax, t) !== null)
    if (first) {
      setIsAsked(true)
      const { field } = problemOf(first, scoreMax, t) ?? {}
      if (field) document.getElementById(fieldId(first.key, field))?.focus()
      return
    }
    setProblem(null)
    keep.mutate(
      {
        found: drafts.flatMap(d => {
          const review = without.find(r => r.id === d.target)
          return review
            ? [{ review: review.id, changes: changesOf(d, review, t) }]
            : []
        }),
        added: drafts.filter(d => d.target === null).map(toReview),
      },
      {
        onSuccess: change => {
          offerUndo(
            t('submissions.review.kept', { count: drafts.length }),
            change
          )
          setText('')
          setDrafts(null)
          onClose()
        },
        onError: error => setProblem(errorText(error)),
      }
    )
  }

  return (
    <Dialog open={isOpen} onOpenChange={open => !open && onClose()}>
      <DialogContent className="sm:max-w-[45rem]">
        <DialogHeader>
          <DialogTitle>
            {t(
              drafts === null
                ? 'submissions.review.paste'
                : 'submissions.review.check'
            )}
          </DialogTitle>
          <DialogDescription>
            {t(
              drafts === null
                ? 'submissions.review.pasteHint'
                : 'submissions.review.checkHint'
            )}
          </DialogDescription>
        </DialogHeader>
        {drafts === null ? (
          <Textarea
            autoFocus
            value={text}
            onChange={e => setText(e.target.value)}
            spellCheck={false}
            aria-label={t('submissions.review.paste')}
            placeholder={t('submissions.review.pastePlaceholder')}
            className="h-[45vh] field-sizing-fixed"
          />
        ) : (
          <div className="dialog-scroll flex max-h-[60vh] flex-col gap-6">
            {drafts.map(draft => (
              <DraftFields
                key={draft.key}
                draft={draft}
                without={without}
                isHere={
                  draft.target === null && here.includes(draft.reviewer.trim())
                }
                problem={isAsked ? problemOf(draft, scoreMax, t) : null}
                onSplit={at => split(draft.key, at)}
                onChange={to => change(draft.key, to)}
                onRemove={() =>
                  setDrafts(drafts.filter(d => d.key !== draft.key))
                }
              />
            ))}
          </div>
        )}
        <FieldNote id="paste-problem" className="empty:hidden">
          {problem ?? (isTwice && t('submissions.review.twice'))}
        </FieldNote>
        <DialogFooter>
          {drafts !== null && (
            <div className="me-auto flex gap-1">
              <Button variant="ghost" onClick={() => setDrafts(null)}>
                {t('submissions.review.backToText')}
              </Button>
              {drafts.length > 1 && (
                <Button variant="ghost" onClick={asOne}>
                  {t('submissions.review.asOne')}
                </Button>
              )}
            </div>
          )}
          <Button variant="outline" onClick={onClose}>
            {t('projects.cancel')}
          </Button>
          {drafts === null ? (
            <Button
              loading={isReading}
              disabled={text.trim() === ''}
              onClick={() => void read()}
            >
              {t('submissions.review.read')}
            </Button>
          ) : (
            <Button
              loading={keep.isPending}
              disabled={drafts.length === 0}
              onClick={submit}
            >
              {t('submissions.review.keep', { count: drafts.length })}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
