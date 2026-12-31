/**
 * Keys for the note in use, from wherever the focus is on the page: Ctrl+F,
 * Ctrl+H and F3 to find, Ctrl+Shift+O for the outline. In the text the
 * editor has the first ones itself and says so with preventDefault.
 */
import { useEffect, useEffectEvent } from 'react'
import type { EditorHandle } from '@/components/note-editor'

const OVER = '[role="dialog"], [role="alertdialog"], [role="menu"]'

export function useLongNoteKeys(
  isInUse: boolean,
  editor: React.RefObject<EditorHandle | null>,
  onSide: () => void
): void {
  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || document.querySelector(OVER)) return
    // The versions of the note lie over it.
    if (document.querySelector('.note-row')?.closest('[inert]')) return
    const isCtrl = (e.ctrlKey || e.metaKey) && !e.altKey
    const key = e.key.toLowerCase()
    if (isCtrl && e.shiftKey && key === 'o') onSide()
    else if (isCtrl && !e.shiftKey && key === 'f') editor.current?.find?.(false)
    else if (isCtrl && !e.shiftKey && key === 'h') editor.current?.find?.(true)
    else if (key === 'f3') editor.current?.findNext?.(e.shiftKey ? -1 : 1)
    else return
    e.preventDefault()
  })
  useEffect(() => {
    if (!isInUse) return
    const listener = (e: KeyboardEvent) => onKeyDown(e)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [isInUse])
}
