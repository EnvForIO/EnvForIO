/**
 * Back and forward with Alt+Left and Alt+Right or the mouse's side buttons,
 * and starts taking down the places.
 */
import { useEffect } from 'react'
import { getPlatform } from '@/hooks/use-platform'
import { goBack, goForward, startHistory } from '@/lib/history/history'

const SIDE_BUTTONS: Record<number, () => void> = { 3: goBack, 4: goForward }
const KEYS: Record<string, () => void> = {
  ArrowLeft: goBack,
  ArrowRight: goForward,
}
const OPEN_DIALOG =
  '[data-slot="dialog-content"], [data-slot="alert-dialog-content"]'
const TEXT = 'input, textarea, [contenteditable="true"]'

export function useHistoryKeys(): void {
  useEffect(startHistory, [])

  useEffect(() => {
    // Nothing moves behind an open dialog.
    const isFree = () => document.querySelector(OPEN_DIALOG) === null

    const onKeyDown = (e: KeyboardEvent) => {
      const go = KEYS[e.key]
      if (!go || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
      // On a Mac these keys go from word to word.
      const isInText = e.target instanceof Element && e.target.closest(TEXT)
      if (isInText && getPlatform() === 'macos') return
      // Before the note editor, which moves its cursor with them.
      e.preventDefault()
      e.stopPropagation()
      if (isFree()) go()
    }
    const onMouse = (e: MouseEvent) => {
      const go = SIDE_BUTTONS[e.button]
      if (!go) return
      e.preventDefault() // the web view has a history of its own
      if (e.type === 'mouseup' && isFree()) go()
    }
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('mousedown', onMouse, true)
    window.addEventListener('mouseup', onMouse, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('mousedown', onMouse, true)
      window.removeEventListener('mouseup', onMouse, true)
    }
  }, [])
}
