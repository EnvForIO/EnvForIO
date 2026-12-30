/**
 * A reviewer's score or recommendation without the text of the review: a
 * letter often has no more, and the text can be pasted later.
 */
import { inRow } from '@/i18n/words'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { errorText } from '@/api/error-text'
import { useKeepPasted } from '@/api/submission-edits'
import { FieldNote } from '@/components/FieldNote'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { Submission } from '@/lib/tauri-bindings'
import {
  EMPTY,
  problemOf,
  toReview,
  type Draft,
  type NumberName,
} from './draft-review'
import { FormPopover, type FormOf } from './FormPopover'

export function AddReviewer({
  submission,
  count,
  children,
}: {
  submission: Submission
  count: number // the reviewers there are
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(false)
  return (
    <FormPopover<Draft>
      isOpen={isOpen}
      onOpen={setIsOpen}
      align="start"
      className="w-auto max-w-[calc(100vw-2rem)] min-w-80"
      trigger={
        <button
          type="button"
          aria-label={t('submissions.review.addReviewer')}
          className="-mx-1 rounded-sm px-1 hover:bg-accent data-[state=open]:bg-accent"
        >
          {children}
        </button>
      }
    >
      {form => <Form {...form} submission={submission} count={count} />}
    </FormPopover>
  )
}

function Form({
  draft: before,
  keep: change,
  close,
  submission: s,
  count,
}: FormOf<Draft> & { submission: Submission; count: number }) {
  const { t } = useTranslation()
  const noteId = useId()
  const keep = useKeepPasted(s.id)
  const [isAsked, setIsAsked] = useState(false)
  const draft: Draft = before ?? {
    ...EMPTY,
    key: 0,
    reviewer: t('submissions.review.reviewerNumber', { number: count + 1 }),
    scoreMax: s.scoreMax === null ? '' : String(s.scoreMax),
    text: '',
  }
  const set = (to: Partial<Draft>) => change({ ...draft, ...to })
  const isEmpty =
    draft.score.trim() === '' && draft.recommendation.trim() === ''
  const problem =
    problemOf(draft, s.scoreMax, t, false) ??
    (isEmpty
      ? { field: 'score', text: t('submissions.review.needsScore') }
      : null)
  const submit = () => {
    if (problem) return setIsAsked(true)
    keep.mutate({ added: [toReview(draft)], found: [] }, { onSuccess: close })
  }

  const number = (name: NumberName, label: string) => (
    <Input
      inputMode="decimal"
      autoFocus={name === 'score'}
      value={draft[name]}
      onChange={e => set({ [name]: e.target.value })}
      aria-label={label}
      aria-invalid={(isAsked && problem?.field === name) || undefined}
      aria-describedby={noteId}
      className="h-8 w-14 px-2 text-center"
    />
  )
  const pair = (name: 'score' | 'confidence') => {
    const label = t(`submissions.review.${name}`)
    return (
      <>
        <span className="pe-3 text-muted-foreground">{label}</span>
        {number(name, label)}
        <span className="text-muted-foreground">
          {t('submissions.paper.scoreOf')}
        </span>
        {number(`${name}Max`, inRow(label, t('submissions.paper.max')))}
      </>
    )
  }
  return (
    <form
      className="flex flex-col gap-2.5"
      onSubmit={e => {
        e.preventDefault()
        e.stopPropagation()
        submit()
      }}
    >
      <Input
        value={draft.reviewer}
        onChange={e => set({ reviewer: e.target.value })}
        aria-label={t('submissions.review.reviewer')}
        className="h-8"
      />
      {/* The numbers stand under each other, however long the words are. */}
      <div className="grid grid-cols-[auto_auto_auto_auto] items-center justify-start gap-x-1.5 gap-y-2.5 text-ui">
        {pair('score')}
        {pair('confidence')}
      </div>
      <Input
        value={draft.recommendation}
        onChange={e => set({ recommendation: e.target.value })}
        placeholder={t('submissions.review.recommendationPlaceholder')}
        aria-label={t('submissions.review.recommendation')}
        className="h-8"
      />
      <FieldNote id={noteId} className="empty:hidden">
        {keep.error ? errorText(keep.error) : isAsked && problem?.text}
      </FieldNote>
      <Button
        type="submit"
        size="sm"
        loading={keep.isPending}
        className="self-end"
      >
        {t('submissions.review.addReviewer')}
      </Button>
    </form>
  )
}
