/**
 * Gives focus back to what had it before a dialog opened. Radix does this only
 * for a dialog opened by its own Trigger; the app opens dialogs from state, so
 * focus was lost and the keyboard started again from the top of the window.
 * Render it inside a dialog's content, so that it mounts and unmounts with it.
 */
import { useEffect, useState } from 'react'

export function ReturnFocus() {
  // Read while rendering: an autoFocus field takes focus before any effect runs.
  const [opener] = useState(() => document.activeElement)

  useEffect(
    () => () => {
      // Once the dialog is gone and no longer traps focus. If focus is already
      // somewhere (a dialog opened from this one, say), leave it there.
      setTimeout(() => {
        if (
          opener instanceof HTMLElement &&
          document.activeElement === document.body
        )
          opener.focus({ preventScroll: true })
      })
    },
    [opener]
  )

  return null
}
