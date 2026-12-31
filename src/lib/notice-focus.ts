/**
 * Where the focus is around a message. A message goes by itself, or with the
 * click on its button, and the focus must not fall to the page with it: there
 * Ctrl+Z asks the app and not the note one was writing in.
 *
 * - by mouse its buttons do not take the focus at all
 * - by keyboard (Alt+T) the focus is given back before the button does
 *   anything, so what it opens can take the focus and keeps it
 * - when the message with the focus goes otherwise, it is given back then
 *
 * sonner gives it back only when another element takes it, not when the
 * message is taken from the page.
 */
export const LIST = '[data-sonner-toaster]'
const GONE = '[data-sonner-toast][data-removed="true"]'

export const isInNotices = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest(LIST) !== null

/** Where the focus came from; null for the page itself. */
let before: HTMLElement | null = null
let isInside = false

const isInSight = (element: HTMLElement): boolean =>
  element.isConnected &&
  !element.closest('[inert]') &&
  (element.checkVisibility?.({ visibilityProperty: true }) ?? true)

/** Puts the focus where it was, if that is still there. */
export function leaveNotices(): boolean {
  const to = before
  before = null
  if (!to || !isInSight(to)) return false
  to.focus({ preventScroll: true })
  return true
}

const buttonOf = (target: EventTarget | null) =>
  isInNotices(target) && (target as Element).closest('button')

export function watchNoticeFocus(signal: AbortSignal): void {
  const early = { signal, capture: true }
  const going = new MutationObserver(() => {
    const at = document.activeElement
    if (!isInside || (at !== document.body && !at?.closest(GONE))) return
    isInside = false
    going.disconnect()
    leaveNotices()
  })
  signal.addEventListener('abort', () => going.disconnect())

  document.addEventListener(
    'focusin',
    ({ target, relatedTarget }) => {
      if (!isInNotices(target)) {
        isInside = false
        going.disconnect()
        return
      }
      // Still in there when the window comes back to the front.
      if (isInside) return
      isInside = true
      before = relatedTarget instanceof HTMLElement ? relatedTarget : null
      const all = (target as Element).closest(LIST)?.parentElement
      if (all)
        going.observe(all, {
          childList: true,
          subtree: true,
          attributeFilter: ['data-removed'],
        })
    },
    early
  )
  document.addEventListener(
    'mousedown',
    e => buttonOf(e.target) && e.preventDefault(),
    early
  )
  // Before the button's own handler.
  document.addEventListener(
    'click',
    e => {
      if (buttonOf(e.target) && isInNotices(document.activeElement))
        leaveNotices()
    },
    early
  )
}
