/**
 * Where an idea is in its checklist, in words. The step itself is worked out
 * in Rust (`Idea.currentStep`): the first open one after the last ticked.
 */
import type { TFunction } from 'i18next'
import i18n from '@/i18n/config'
import type { Idea, IdeaStep } from '@/lib/tauri-bindings'

const USUAL = [
  'literature',
  'hypothesis',
  'design',
  'implementation',
  'analysis',
  'writing',
  'submission',
  'wrapUp',
] as const
type Usual = (typeof USUAL)[number]

/** What an idea without steps is offered (the workflow of Seedbank). Once
 *  taken they are the user's words and stay in the language they came in. */
export const usualSteps = (t: TFunction): string[] =>
  USUAL.map(step => t(`ideas.step.${step}`))

const ENGLISH = i18n.getFixedT('en')

/** Whether a title is that of a usual step, in the interface's language or in
 *  English: older ideas were given the English ones without asking. */
export const isStep = (title: string, step: Usual, t: TFunction): boolean =>
  [t, ENGLISH].some(
    of => of(`ideas.step.${step}`).toLowerCase() === title.trim().toLowerCase()
  )

type Progress = Pick<Idea, 'stepCount' | 'stepsDone' | 'currentStep' | 'stepAt'>

/** "Step 3 of 8: Experiment design", "All 8 steps done"; null while none is
 *  ticked, as nobody has said then where the idea is. */
export function stepText(idea: Progress, t: TFunction): string | null {
  const { stepCount: of, stepsDone: done, currentStep: step, stepAt } = idea
  if (step !== null) return t('ideas.current', { at: stepAt, of, step })
  if (done === 0) return null
  return done === of
    ? t('ideas.allStepsDone', { count: of })
    : t('ideas.stepsDone', { done, of })
}

/** False for no steps, and for the usual ones that nobody touched. */
export const hasOwnSteps = (steps: IdeaStep[], t: TFunction): boolean =>
  steps.some(
    ({ title, doneOn }) =>
      doneOn !== null || !USUAL.some(step => isStep(title, step, t))
  )
