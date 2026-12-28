import { expect, it } from 'vitest'
import { nextStatus } from './use-paper-keys'

it('goes round the reading statuses', () => {
  expect(nextStatus(null)).toBe('ToRead')
  expect(nextStatus('ToRead')).toBe('Reading')
  expect(nextStatus('Reading')).toBe('Read')
  expect(nextStatus('Read')).toBe('ToRead')
})
