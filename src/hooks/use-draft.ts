/**
 * What is being typed into a field that saves when it loses focus.
 *
 * Until something is typed the field follows `saved`, so a field that nobody
 * touched never writes an old text back. What was typed stays in the field
 * until it is saved, also when saving fails, and is saved too when the field
 * goes away without losing focus first (a shortcut opened another page).
 *
 * With a `check`, a text that cannot be read is not sent: it stays, and
 * `problem` says what is wrong until it is typed in again. When the field
 * goes away such a text is dropped, the one case where nothing can be saved.
 */
import { useEffect, useEffectEvent, useState } from 'react'
import type { Check } from '@/lib/checks'
import type { Field } from './use-field'

export function useDraft(
  saved: string,
  /** Resolves to true when the field can follow `saved` again. */
  save: (text: string) => Promise<boolean>,
  check?: Check
): Field {
  const [draft, setDraft] = useState<string | null>(null) // null = not typed in
  const [sent, setSent] = useState<string | null>(null) // being saved
  const [refused, setRefused] = useState<string | null>(null)
  const problem = (draft !== null && check?.(draft)) || null

  const commit = () => {
    if (draft === null || draft === sent) return true
    if (draft === saved) {
      setDraft(null)
      return true
    }
    if (problem) {
      setRefused(draft)
      return false
    }
    setSent(draft)
    void save(draft).then(done => {
      setSent(now => (now === draft ? null : now))
      if (done) setDraft(now => (now === draft ? null : now))
    })
    return true
  }

  const leave = useEffectEvent(commit)
  useEffect(() => () => void leave(), [])

  return {
    value: draft ?? saved,
    change: text => {
      setRefused(null)
      setDraft(text)
    },
    commit,
    revert: () => {
      setRefused(null)
      setDraft(null)
      return draft !== null
    },
    problem: refused === draft ? problem : null,
    isSaving: sent !== null,
  }
}
