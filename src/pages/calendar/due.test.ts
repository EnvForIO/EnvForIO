import { expect, it } from 'vitest'
import { dueMark } from './due'

it('is red when late, amber within two days, quiet otherwise', () => {
  const mark = (dueDate: string, doneAt: string | null = null) =>
    dueMark({ dueDate, doneAt }, '2026-12-30')
  expect(mark('2026-12-29')).toBe('late')
  expect(mark('2026-12-30')).toBe('soon')
  expect(mark('2027-01-01')).toBe('soon')
  expect(mark('2027-01-02')).toBe('later')
  expect(mark('2026-12-29', '2026-12-29T10:00:00')).toBe('later')
})
