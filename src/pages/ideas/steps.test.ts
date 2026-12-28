import { expect, it } from 'vitest'
import i18n from '@/i18n/config'
import type { IdeaStep } from '@/lib/tauri-bindings'
import { hasOwnSteps, stepText, USUAL_STEPS } from './steps'

const t = i18n.t.bind(i18n)
const at = (stepsDone: number, currentStep: string | null, stepAt = 3) =>
  stepText({ stepCount: 8, stepsDone, currentStep, stepAt }, t)

it('says where an idea is, once somebody has', () => {
  expect(at(2, 'Experiment design')).toBe('Step 3 of 8: Experiment design')
  expect(at(0, null)).toBeNull()
  expect(at(8, null)).toBe('All 8 steps done')
  expect(at(3, null)).toBe('3 of 8 steps done')
})

it('tells steps that were only given from those of the user', () => {
  const step = (title: string, doneOn: string | null = null) =>
    ({ title, doneOn }) as IdeaStep
  const given = USUAL_STEPS.map(title => step(title))
  expect(hasOwnSteps([])).toBe(false)
  expect(hasOwnSteps(given)).toBe(false)
  expect(hasOwnSteps([...given, step('Ask the clinic')])).toBe(true)
  expect(hasOwnSteps([step('Hypothesis', '2026-12-01')])).toBe(true)
})
