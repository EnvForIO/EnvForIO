/**
 * Where an idea is in its checklist, in words. The step itself is worked out
 * in Rust (`Idea.currentStep`): the first open one after the last ticked.
 */
import type { TFunction } from 'i18next'
import type { Idea, IdeaStep } from '@/lib/tauri-bindings'

/** What an idea without steps is offered, as `USUAL_STEPS` in Rust. Older
 *  ideas were given them without asking. */
export const USUAL_STEPS = [
  'Literature review',
  'Hypothesis',
  'Experiment design',
  'Implementation',
  'Analysis',
  'Writing',
  'Submission prep',
  'Wrap-up',
]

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
export const hasOwnSteps = (steps: IdeaStep[]): boolean =>
  steps.some(
    ({ title, doneOn }) => doneOn !== null || !USUAL_STEPS.includes(title)
  )
