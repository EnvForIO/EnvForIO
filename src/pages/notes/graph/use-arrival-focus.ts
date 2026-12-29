/**
 * Where the keyboard goes on the graph: to the list when it opens, and again
 * when what had the focus is gone, as "Center here" is with its card.
 */
import { useEffect, useRef, type RefObject } from 'react'
import { LIST_ID } from './GraphList'

const AGAIN = 40 // ms

/** The palette and menus put the focus back themselves, after they closed. */
const isCovered = () =>
  document.querySelector('[role=dialog], [role=menu]') !== null

export function useArrivalFocus(
  page: RefObject<HTMLElement | null>,
  isReady: boolean, // the list is there
  centre: string | null
): void {
  const hasArrived = useRef(false)
  useEffect(() => {
    if (!isReady) return
    let timer = 0
    const settle = () => {
      if (isCovered()) {
        timer = window.setTimeout(settle, AGAIN)
        return
      }
      // Once more after they closed: they do it a moment later.
      timer = window.setTimeout(() => {
        const now = document.activeElement
        const isLost = now === null || now === document.body
        const isHere = page.current?.contains(now) ?? false
        if (isLost || (!hasArrived.current && !isHere))
          document.getElementById(LIST_ID)?.focus({ preventScroll: true })
        hasArrived.current = true
      }, AGAIN)
    }
    settle()
    return () => clearTimeout(timer)
  }, [page, isReady, centre])
}
