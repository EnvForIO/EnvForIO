import { expect, it } from 'vitest'
import i18n from '@/i18n/config'
import { showLanguage } from '@/i18n/start'
import type { IdeaStep } from '@/lib/tauri-bindings'
import { hasOwnSteps, isStep, stepText, usualSteps } from './steps'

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
  const given = usualSteps(t).map(title => step(title))
  expect(hasOwnSteps([], t)).toBe(false)
  expect(hasOwnSteps(given, t)).toBe(false)
  expect(hasOwnSteps([...given, step('Ask the clinic')], t)).toBe(true)
  expect(hasOwnSteps([step('Hypothesis', '2026-12-01')], t)).toBe(true)
})

it('offers them in the language and still knows the English ones', async () => {
  const english = usualSteps(t)
  await showLanguage('en-XA')
  const here = usualSteps(t)
  expect(here[0]).not.toBe(english[0])
  const steps = [...english, ...here].map(title => ({ title, doneOn: null }))
  expect(hasOwnSteps(steps as IdeaStep[], t)).toBe(false)
  expect(isStep('Writing', 'writing', t)).toBe(true)
  expect(isStep(here[5] ?? '', 'writing', t)).toBe(true)
  await showLanguage('en')
})
