/**
 * Holds the clock of the messages (`lib/notice.ts`) while the window is not
 * in front, or the pointer or the focus is on them, and lets Escape dismiss
 * the one that has the focus. Alt+T, which leads to them, is sonner's own.
 * Draws nothing; mounted once beside the `Toaster`.
 */
import { useEffect } from 'react'
import { toast, useSonner } from 'sonner'
import { holdNotices, syncNotices } from '@/lib/notice'

const LIST = '[data-sonner-toaster]'
const MESSAGE = '[data-sonner-toast]:not([data-removed="true"])'

const isOn = (target: EventTarget | null) =>
  target instanceof Element && target.closest(LIST) !== null

/** Dismisses the message with the focus, or the newest when the list has it. */
function dismissFocused(e: KeyboardEvent): void {
  if (e.key !== 'Escape' || e.isComposing) return
  const at = document.activeElement
  const list = at?.closest(LIST)
  if (!(at instanceof HTMLElement) || !list) return
  e.preventDefault()
  // Newest first on the page, oldest first in sonner's list.
  const index = [...list.querySelectorAll(MESSAGE)].findIndex(m =>
    m.contains(at)
  )
  const id = toast.getToasts().at(-1 - Math.max(0, index))?.id
  if (id !== undefined) toast.dismiss(id)
  at.blur() // sonner then gives the focus back to where it was
}

export function NoticeClock() {
  const { toasts } = useSonner()
  // One came or went: another may have come to the front.
  useEffect(syncNotices, [toasts])

  useEffect(() => {
    const listening = new AbortController()
    const { signal } = listening
    const early = { signal, capture: true, passive: true }
    window.addEventListener('blur', () => holdNotices('window', true), {
      signal,
    })
    window.addEventListener('focus', () => holdNotices('window', false), {
      signal,
    })
    document.addEventListener(
      'pointerover',
      e => holdNotices('pointer', isOn(e.target)),
      early
    )
    document.addEventListener(
      'pointerout',
      e => e.relatedTarget === null && holdNotices('pointer', false),
      early
    )
    document.addEventListener(
      'focusin',
      e => holdNotices('focus', isOn(e.target)),
      early
    )
    document.addEventListener(
      'focusout',
      e => holdNotices('focus', isOn(e.relatedTarget)),
      early
    )
    document.addEventListener('keydown', dismissFocused, { signal })
    return () => listening.abort()
  }, [])

  return null
}
