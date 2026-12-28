/**
 * The text of a field in a form or an add row, checked when the cursor
 * leaves it or on Enter, never while typing. A field that saves by itself is
 * `useDraft`, which gives the same `Field`.
 */
import { useState } from 'react'
import type { Check, Problem } from '@/lib/checks'
import { stepMinutes } from '@/lib/read-minutes'

export interface Field {
  value: string
  change: (text: string) => void
  /** Call on blur and on Enter. False: it cannot be read, and says so. */
  commit: () => boolean
  /** Back to what is saved; false when nothing was typed. */
  revert: () => boolean
  problem: Problem | null
  isSaving: boolean
}

export function useField(
  value: string,
  onChange: (text: string) => void,
  check: Check
): Field {
  const [refused, setRefused] = useState<string | null>(null)
  const problem = check(value)
  return {
    value,
    change: text => {
      setRefused(null)
      onChange(text)
    },
    commit: () => {
      setRefused(problem && value)
      return problem === null
    },
    revert: () => false,
    problem: refused === value ? problem : null,
    isSaving: false,
  }
}

/** What an <input> needs of a field; `noteId` is its `FieldNote`. */
export const inputProps = (field: Field, noteId: string) => ({
  value: field.value,
  onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
    field.change(e.target.value),
  onBlur: () => void field.commit(),
  'aria-invalid': field.problem !== null || undefined,
  'aria-describedby': noteId,
})

/** The keys of a field with an estimate. True: this was one of them. */
export function stepOnArrows(e: React.KeyboardEvent, field: Field): boolean {
  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return false
  if (e.ctrlKey || e.metaKey || e.altKey) return false
  e.preventDefault()
  const step = e.shiftKey ? 60 : 15
  if (field.problem === null)
    field.change(stepMinutes(field.value, e.key === 'ArrowUp' ? step : -step))
  return true
}
