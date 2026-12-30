/** One review read from a pasted text, to check: who, the scores, its words. */
import { inRow } from '@/i18n/words'
import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ScissorsIcon } from 'lucide-react'
import { XIcon } from '@/components/marks'
import { FieldNote } from '@/components/FieldNote'
import { IconButton } from '@/components/IconButton'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import type { Review } from '@/lib/tauri-bindings'
import {
  fieldId,
  newNameOf,
  type Draft,
  type DraftProblem,
  type NumberName,
} from './draft-review'
import { readNumber } from './numbers'

const NEW = 'new'

export function DraftFields({
  draft,
  without,
  isHere,
  problem,
  onChange,
  onSplit,
  onRemove,
}: {
  draft: Draft
  without: Review[] // those it can belong to
  isHere: boolean // another review of this name
  problem: DraftProblem | null
  onChange: (to: Partial<Draft>) => void
  onSplit: (at: number) => void
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const noteId = useId()
  const text = useRef<HTMLTextAreaElement>(null)
  const [isAtEdge, setIsAtEdge] = useState(false)

  const theirs = without.find(r => r.id === draft.target)
  const newName = theirs ? newNameOf(draft, theirs, t) : null
  const typedScore = readNumber(draft.score)

  /** What a field needs to be found, and to say what is wrong in it. */
  const field = (name: DraftProblem['field']) => ({
    id: fieldId(draft.key, name),
    'aria-invalid': problem?.field === name || undefined,
    'aria-describedby': problem?.field === name ? noteId : undefined,
  })
  const number = (name: NumberName, label: string) => (
    <Input
      inputMode="decimal"
      value={draft[name]}
      onChange={e => onChange({ [name]: e.target.value })}
      aria-label={inRow(label, draft.reviewer)}
      className="w-14 px-2 text-center text-foreground"
      {...field(name)}
    />
  )
  const pair = (name: 'score' | 'confidence') => {
    const label = t(`submissions.review.${name}`)
    return (
      <span className="flex items-center gap-1.5 text-ui text-muted-foreground">
        {label}
        {number(name, label)}
        {t('submissions.paper.scoreOf')}
        {number(`${name}Max`, inRow(label, t('submissions.paper.max')))}
      </span>
    )
  }
  const split = () => {
    const at = text.current?.selectionStart ?? 0
    const isInside =
      draft.text.slice(0, at).trim() !== '' &&
      draft.text.slice(at).trim() !== ''
    setIsAtEdge(!isInside)
    if (isInside) onSplit(at)
    else text.current?.focus()
  }

  return (
    <div className="relative flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pe-8">
        {without.length > 0 && (
          <div className="flex items-center gap-2 text-ui text-muted-foreground">
            {t('submissions.review.belongsTo')}
            <Select
              value={draft.target === null ? NEW : String(draft.target)}
              onValueChange={to =>
                onChange({ target: to === NEW ? null : Number(to) })
              }
            >
              <SelectTrigger
                aria-label={t('submissions.review.belongsTo')}
                className="w-52 text-foreground"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {without.map(r => (
                  <SelectItem key={r.id} value={String(r.id)}>
                    {r.score === null
                      ? r.reviewer
                      : t('submissions.review.withScore', {
                          reviewer: r.reviewer,
                          score: r.score,
                        })}
                  </SelectItem>
                ))}
                <SelectItem value={NEW}>
                  {t('submissions.review.newReview')}
                </SelectItem>
              </SelectContent>
            </Select>
            {newName !== null && (
              <span>
                {t('submissions.review.nameBecomes', { name: newName })}
              </span>
            )}
          </div>
        )}
        {draft.target === null && (
          <>
            <Input
              value={draft.reviewer}
              onChange={e => onChange({ reviewer: e.target.value })}
              aria-label={t('submissions.review.reviewer')}
              className="w-44"
              {...field('reviewer')}
            />
            {pair('score')}
            {pair('confidence')}
            <Input
              value={draft.recommendation}
              onChange={e => onChange({ recommendation: e.target.value })}
              placeholder={t('submissions.review.recommendationPlaceholder')}
              aria-label={inRow(
                t('submissions.review.recommendation'),
                draft.reviewer
              )}
              className="w-64"
            />
          </>
        )}
        <IconButton
          label={t('submissions.review.leaveOut', {
            reviewer: draft.reviewer,
          })}
          onClick={onRemove}
          className="absolute! end-2 top-2.5 text-muted-foreground hover:text-foreground"
        >
          <XIcon className="size-4" />
        </IconButton>
      </div>
      {draft.isMeta && draft.target === null && (
        <p className="text-xs text-muted-foreground">
          {t('submissions.review.metaHint')}
        </p>
      )}
      {theirs?.score != null &&
        typeof typedScore === 'number' &&
        theirs.score !== typedScore && (
          <p className="text-xs text-soon">
            {t('submissions.review.otherScore', {
              reviewer: theirs.reviewer,
              score: theirs.score,
              typed: typedScore,
            })}
          </p>
        )}
      {isHere && (
        <p className="text-xs text-soon">
          {t('submissions.review.isHere', { reviewer: draft.reviewer })}
        </p>
      )}
      <Textarea
        ref={text}
        value={draft.text}
        onChange={e => {
          setIsAtEdge(false)
          onChange({ text: e.target.value })
        }}
        spellCheck={false}
        aria-label={t('submissions.review.textOf', {
          reviewer: draft.reviewer,
        })}
        className="max-h-56 min-h-24"
        {...field('text')}
      />
      <div className="flex items-start gap-3">
        <FieldNote id={noteId} className="flex-1 pt-1.5">
          {problem?.text ?? (isAtEdge && t('submissions.review.splitHint'))}
        </FieldNote>
        <Button size="sm" variant="ghost" onClick={split}>
          <ScissorsIcon />
          {t('submissions.review.split')}
        </Button>
      </div>
    </div>
  )
}
