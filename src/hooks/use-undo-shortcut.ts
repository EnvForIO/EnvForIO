/**
 * Ctrl+Z (Cmd+Z on macOS) undoes the last task change or deletion, unless
 * the cursor is in a text field, where it keeps undoing typing as usual, or
 * a menu or a dialog is open: what it changed would be behind it.
 */
import { useEffect, useEffectEvent } from 'react'
import { useUndoAndTell } from './use-undo-toast'

// A list on a page has the role of a listbox, too; a select's is in a popper.
const OPEN =
  '[role="menu"], [role="dialog"], [role="alertdialog"], [data-radix-popper-content-wrapper] [role="listbox"]'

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
      if (document.querySelector(OPEN)) return
      e.preventDefault()
      undo()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
