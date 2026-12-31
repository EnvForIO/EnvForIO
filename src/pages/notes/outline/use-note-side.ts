/**
 * Whether what is at the side of a note shows: beside the text, which is
 * remembered for all notes, or in a narrow one as a panel over it.
 */
import { useEffect, useState } from 'react'
import { useLayoutStore } from '@/store/layout-store'

/** `@container (min-width: 48rem)` in side.css and pages.css. */
const WIDE = 48 // rem

/** Whether the note has room for it beside the text. */
function useIsWide(pane: React.RefObject<HTMLElement | null>): boolean {
  const [isWide, setIsWide] = useState(true)
  useEffect(() => {
    const box = pane.current
    if (!box) return
    const measure = () => {
      const rem = parseFloat(
        getComputedStyle(document.documentElement).fontSize
      )
      if (box.clientWidth > 0) setIsWide(box.clientWidth >= WIDE * (rem || 16))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    return () => observer.disconnect()
  }, [pane])
  return isWide
}

export function useNoteSide(pane: React.RefObject<HTMLElement | null>) {
  const isWide = useIsWide(pane)
  const isBeside = useLayoutStore(state => state.showsNoteSide)
  const setBeside = useLayoutStore(state => state.setShowsNoteSide)
  const [isAsked, setIsAsked] = useState(false)
  const isOver = isAsked && !isWide
  const isShown = isWide ? isBeside : isOver
  return {
    isShown,
    isOver,
    look: isOver ? 'over' : isWide && isBeside ? 'beside' : 'off',
    set: (on: boolean) => (isWide ? setBeside(on) : setIsAsked(on)),
  }
}
