import { expect, it } from 'vitest'
import { saysItsName } from './own-title'

it.each([
  ['# Message budgets\n\nA fixed channel', true],
  ['\n\n# message  budgets #\n', true],
  ['---\ntags: [a]\n---\n# Message budgets', true],
  ['--- \ntags: [a]\n---\n# Message budgets', true],
  ['---\nA few words.\n---\n# Message budgets', false],
  ['Message budgets\n===\ntext', true],
  ['## Message budgets', true],
  ['# Budgets\n\n# Message budgets', false],
  ['A line first\n\n# Message budgets', false], // the page would begin without a title
  ['#Message budgets', false],
  ['', false],
])('%j', (text, says) => {
  expect(saysItsName(text, 'Message budgets')).toBe(says)
})

it('knows a heading with what a file name cannot have', () => {
  expect(saysItsName('# What is it: a test?', 'What is it a test')).toBe(true)
})
