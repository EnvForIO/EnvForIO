/**
 * Ctrl+Z (Cmd+Z on macOS) undoes the last task change or deletion, unless
 * the cursor is in a text field, where it keeps undoing typing as usual.
 */
import { useEffect, useEffectEvent } from 'react'
import { useUndoAndTell } from './use-undo-toast'

export function useUndoShortcut(): void {
  const undo = useEffectEvent(useUndoAndTell())

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() !== 'z' ||
        !(e.ctrlKey || e.metaKey) ||
        e.shiftKey
      )
        return
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, [contenteditable="true"]')) return
      e.preventDefault()
      undo()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
