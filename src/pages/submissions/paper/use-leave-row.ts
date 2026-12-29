/** For a popover that deletes the row it was opened from: the focus goes to the
 *  heading of its list then, as the button it came from is gone. */
import { useRef } from 'react'

export type Heading = 'submission-dates' | 'submission-history'

export function useLeaveRow(heading: Heading) {
  const isLeaving = useRef(false)
  return {
    leaveRow: () => {
      isLeaving.current = true
    },
    onCloseAutoFocus: (event: Event) => {
      if (!isLeaving.current) return
      isLeaving.current = false
      event.preventDefault()
      document.getElementById(heading)?.focus({ preventScroll: true })
    },
  }
}
