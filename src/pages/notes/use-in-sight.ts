/**
 * Whether the side of the note that an element is in can be seen: the note is
 * no strip at the edge of the row, and its side is not closed (`data-side`,
 * see NoteSide.tsx). The element itself need not be drawn.
 */
import { useState } from 'react'

const SEEN = 0.2 // of the note; a strip shows less

export function useInSight() {
  const [isInSight, setIsInSight] = useState(false)
  const watch = (element: HTMLElement | null) => {
    const pane = element?.closest<HTMLElement>('.note-pane')
    if (!pane || typeof IntersectionObserver === 'undefined') return
    let isSeen = false
    const tell = () => setIsInSight(isSeen && pane.dataset['side'] !== 'off')
    const seen = new IntersectionObserver(
      entries => {
        isSeen = (entries.at(-1)?.intersectionRatio ?? 0) >= SEEN
        tell()
      },
      { threshold: SEEN }
    )
    const opened = new MutationObserver(tell)
    seen.observe(pane)
    opened.observe(pane, { attributeFilter: ['data-side'] })
    return () => {
      seen.disconnect()
      opened.disconnect()
    }
  }
  return { isInSight, watch }
}
