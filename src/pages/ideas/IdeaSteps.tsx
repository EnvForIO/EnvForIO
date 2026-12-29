/**
 * The checklist of an idea, opened from its line of facts: tick a step (the
 * day is kept), delete one, add one. Without any it offers the usual ones. Once the writing is done it offers to
 * set the status that comes after it.
 */
import { useTranslation } from 'react-i18next'
import {
  useAddIdeaStep,
  useAddUsualSteps,
  useDeleteIdeaStep,
  useSaveIdea,
  useSetIdeaStepDone,
} from '@/api/ideas'
import { AddRow } from '@/components/AddRow'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { useGlide } from '@/hooks/use-glide'
import { useKeptText } from '@/hooks/use-kept-text'
import { useDeleteAndOfferUndo } from '@/hooks/use-undo-toast'
import { notice } from '@/lib/notice'
import type { Idea, IdeaStatus, IdeaStep } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { DayText } from '@/components/DayText'
import { useAskWhere } from '@/pages/submissions/around/idea'
import { RemoveButton } from './Part'
import { USUAL_STEPS } from './steps'

/** Before the paper is sent off. */
const BEFORE: IdeaStatus[] = ['Spark', 'Researching', 'InProgress', 'Writing']
const WRITING = 'writing' // the step's name among the usual ones

export function IdeaSteps({ idea, steps }: { idea: Idea; steps: IdeaStep[] }) {
  const { t } = useTranslation()
  const setDone = useSetIdeaStepDone()
  const deleteStep = useDeleteIdeaStep()
  const addStep = useAddIdeaStep()
  const save = useSaveIdea(idea.id)
  const askWhere = useAskWhere(idea)
  const offerUndo = useDeleteAndOfferUndo()
  const [text, setText] = useKeptText(`steps ${idea.id}`)
  const list = useGlide<HTMLDivElement>(idea.id)
  const addUsual = useAddUsualSteps()

  const tick = async (step: IdeaStep, done: boolean) => {
    await setDone.mutateAsync({ id: step.id, done })
    const isWriting = step.title.trim().toLowerCase() === WRITING
    if (!done || !isWriting || !BEFORE.includes(idea.status)) return
    notice(t('ideas.writingDone'), {
      id: `idea-status-${idea.id}`,
      action: {
        label: t('ideas.setSubmitted'),
        onClick: () =>
          void save({ status: 'Submitted' }).then(isSaved => {
            if (isSaved) askWhere()
          }),
      },
    })
  }

  return (
    <div ref={list} className="flex max-w-md flex-col">
      {steps.length === 0 && (
        <div className="flex flex-col items-start gap-2 pt-1 pb-2">
          <p className="text-ui text-muted-foreground">
            {USUAL_STEPS.join(', ')}
          </p>
          <Button
            size="sm"
            variant="outline"
            onClick={() => addUsual.mutate(idea.id)}
          >
            {t('ideas.useUsualSteps')}
          </Button>
        </div>
      )}
      {steps.map((step, i) => (
        <div
          key={step.id}
          data-glide={step.id}
          className="group relative flex min-h-8 items-center gap-3"
        >
          <Checkbox
            checked={step.doneOn !== null}
            onCheckedChange={checked =>
              // Said by the mutation when it fails.
              void tick(step, checked === true).catch(() => undefined)
            }
            aria-label={step.title}
          />
          <span
            className={cn(
              'min-w-0 flex-1 text-ui break-words',
              step.doneOn && 'text-muted-foreground',
              i + 1 === idea.stepAt && 'font-medium'
            )}
          >
            {step.title}
          </span>
          {step.doneOn && (
            <DayText
              date={step.doneOn}
              className="text-xs text-muted-foreground"
            />
          )}
          <RemoveButton
            label={t('ideas.deleteStep')}
            onClick={() =>
              offerUndo(step.title, deleteStep.mutateAsync(step.id))
            }
          />
        </div>
      ))}
      <div className="quiet-add">
        <AddRow
          value={text}
          onChange={setText}
          onAdd={() => {
            if (text.trim() === '') return
            addStep.mutate({ ideaId: idea.id, title: text })
            setText('')
          }}
          placeholder={t('ideas.addStep')}
        />
      </div>
    </div>
  )
}
