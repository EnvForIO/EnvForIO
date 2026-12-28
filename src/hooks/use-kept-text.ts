/**
 * The text of an "add" line that was not added yet. It is still there when
 * its page went away and comes back (another idea was opened in between), for
 * as long as the window lives. Without a key it is a plain state.
 */
import { useState } from 'react'

const kept = new Map<string, string>()

export const keptText = (key: string): string => kept.get(key) ?? ''

export function useKeptText(
  key: string | null
): [string, (change: string | ((now: string) => string)) => void] {
  const [text, setText] = useState(() => (key === null ? '' : keptText(key)))
  return [
    text,
    change => {
      setText(now => {
        const next = typeof change === 'function' ? change(now) : change
        if (key === null) return next
        if (next === '') kept.delete(key)
        else kept.set(key, next)
        return next
      })
    },
  ]
}
