/**
 * Open questions of an idea: what is not known or blocks it. "Answer" opens a
 * field for what was found or is to be tried, saved when it loses the focus;
 * the circle, or "Answered", closes the question. Closed ones are folded.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CircleCheckIcon, CircleHelpIcon } from 'lucide-react'
import {
  useAddIdeaProblem,
  useDeleteIdeaProblem,
  useSaveIdeaProblem,
} from '@/api/ideas'
import { AddRow } from '@/components/AddRow'
import { IconButton } from '@/components/IconButton'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useDraft } from '@/hooks/use-draft'
import { useGlide } from '@/hooks/use-glide'
import { useKeptText } from '@/hooks/use-kept-text'
import { useDeleteAndOfferUndo } from '@/hooks/use-undo-toast'
import { isEnter } from '@/lib/keys'
import type { IdeaProblem } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { AddLine, Part, RemoveButton, Rest } from './Part'
import { lineKey, type Line, split } from './parts'

const SHOWN = 6

export function IdeaQuestions({
  ideaId,
  questions,
  line,
}: {
  ideaId: number
  questions: IdeaProblem[] // open ones first
  line: Line
}) {
  const { t } = useTranslation()
  const add = useAddIdeaProblem()
  const [text, setText] = useKeptText(lineKey(ideaId, 'problems'))
  const list = useGlide<HTMLDivElement>(ideaId)
  if (questions.length === 0 && line.focus === null) return null

  const open = questions.filter(q => !q.isSolved)
  const closed = questions.filter(q => q.isSolved)
  const [shown, more] = split(open, SHOWN)
  const row = (q: IdeaProblem) => <Question key={q.id} question={q} />

  return (
    <Part
      name="problems"
      title={t('ideas.section.problems')}
      note={open.length > 0 ? String(open.length) : undefined}
      onAdd={line.open}
    >
      {line.focus !== null && (
        <AddLine focus={line.focus} onEmpty={line.close}>
          <AddRow
            value={text}
            onChange={setText}
            onAdd={() => {
              if (text.trim() === '') return
              add.mutate({ ideaId, problem: text })
              setText('')
            }}
            placeholder={t('ideas.addProblem')}
          />
        </AddLine>
      )}
      <div ref={list} className="flex flex-col">
        {shown.map(row)}
        {more.length > 0 && (
          <Rest label={t('ideas.more', { count: more.length })}>
            {more.map(row)}
          </Rest>
        )}
        {closed.length > 0 && (
          <Rest label={t('ideas.answered', { count: closed.length })}>
            {closed.map(row)}
          </Rest>
        )}
      </div>
    </Part>
  )
}

function Question({ question }: { question: IdeaProblem }) {
  const { t } = useTranslation()
  const { id, isSolved, solution } = question
  const save = useSaveIdeaProblem(question.ideaId)
  const remove = useDeleteIdeaProblem()
  const offerUndo = useDeleteAndOfferUndo()
  const [isWriting, setIsWriting] = useState(false)
  const answer = useDraft(solution, text => save({ id, solution: text }))
  const setSolved = (to: boolean) => void save({ id, isSolved: to })
  const finish = () => {
    answer.commit()
    setIsWriting(false)
    setSolved(true)
  }

  return (
    <div
      data-glide={id}
      className="group relative flex items-start gap-3 py-1.5"
    >
      <IconButton
        label={isSolved ? t('ideas.markUnsolved') : t('ideas.markSolved')}
        className="mt-0.5"
        onClick={() => setSolved(!isSolved)}
      >
        {isSolved ? (
          <CircleCheckIcon className="size-4 text-finished" />
        ) : (
          <CircleHelpIcon className="size-4 text-soon" />
        )}
      </IconButton>
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            'text-ui break-words',
            isSolved && 'text-muted-foreground'
          )}
        >
          {question.problem}
        </p>
        {isWriting ? (
          <div
            className="mt-1.5 flex flex-col items-start gap-2"
            onBlur={e => {
              if (!e.currentTarget.contains(e.relatedTarget))
                setIsWriting(false)
            }}
          >
            <Textarea
              autoFocus
              value={answer.value}
              onChange={e => answer.change(e.target.value)}
              onBlur={answer.commit}
              onKeyDown={e => {
                if (e.key === 'Escape') e.currentTarget.blur()
                if (!isEnter(e) || !(e.ctrlKey || e.metaKey)) return
                e.preventDefault()
                finish()
              }}
              placeholder={t('ideas.solutionPlaceholder')}
              aria-label={t('ideas.answerTo', { question: question.problem })}
              className="min-h-14"
            />
            {!isSolved && (
              <Button
                size="sm"
                variant="outline"
                keys="CmdOrCtrl+Enter"
                title={t('ideas.markSolved')}
                onClick={finish}
              >
                {t('ideas.isAnswered')}
              </Button>
            )}
          </div>
        ) : (
          answer.value !== '' && (
            <button
              type="button"
              onClick={() => setIsWriting(true)}
              className="mt-0.5 w-full rounded-sm text-start text-ui break-words whitespace-pre-line text-muted-foreground hover:text-foreground"
            >
              {answer.value}
            </button>
          )
        )}
      </div>
      {!isWriting && answer.value === '' && (
        <button
          type="button"
          onClick={() => setIsWriting(true)}
          className="shrink-0 rounded-sm text-xs/5 text-primary hover:underline"
        >
          {t('ideas.answer')}
        </button>
      )}
      <RemoveButton
        label={t('ideas.deleteProblem')}
        onClick={() => offerUndo(question.problem, remove.mutateAsync(id))}
      />
    </div>
  )
}
