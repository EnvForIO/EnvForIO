/**
 * What is being typed into a field that saves when it loses focus.
 *
 * Until something is typed the field follows `saved`, so a field that nobody
 * touched never writes an old text back. What was typed stays in the field
 * until it is saved, also when saving fails, and is saved too when the field
 * goes away without losing focus first (a shortcut opened another page).
 */
import { useEffect, useEffectEvent, useState } from 'react'

export interface Draft {
  value: string
  change: (text: string) => void
  commit: () => void // call on blur
}

export function useDraft(
  saved: string,
  /** Resolves to true when the field can follow `saved` again. */
  save: (text: string) => Promise<boolean>
): Draft {
  const [draft, setDraft] = useState<string | null>(null) // null = not typed in
  const [sent, setSent] = useState<string | null>(null) // being saved

  const commit = () => {
    if (draft === null || draft === sent) return
    if (draft === saved) {
      setDraft(null)
      return
    }
    setSent(draft)
    void save(draft).then(done => {
      setSent(now => (now === draft ? null : now))
      if (done) setDraft(now => (now === draft ? null : now))
    })
  }

  const leave = useEffectEvent(commit)
  useEffect(() => () => leave(), [])

  return { value: draft ?? saved, change: setDraft, commit }
}
