/**
 * The task being typed on the Tasks card. It is kept on this PC until it is
 * added or emptied, because the field goes with every change of tab, and the
 * card can move to another window at any time.
 */
import { useEffect, useState } from 'react'

const KEY = 'duo-card-draft'

function kept(): string {
  try {
    return localStorage.getItem(KEY) ?? ''
  } catch {
    return ''
  }
}

export function useTaskDraft(): [string, (text: string) => void] {
  const [draft, setDraft] = useState(kept)
  useEffect(() => {
    // The other window's last letters can come a moment after this one opens.
    const follow = (event: StorageEvent) => {
      if (event.key === KEY) setDraft(kept())
    }
    window.addEventListener('storage', follow)
    return () => window.removeEventListener('storage', follow)
  }, [])
  const change = (text: string) => {
    setDraft(text)
    try {
      if (text === '') localStorage.removeItem(KEY)
      else localStorage.setItem(KEY, text)
    } catch {
      // Then it lasts as long as the field.
    }
  }
  return [draft, change]
}
