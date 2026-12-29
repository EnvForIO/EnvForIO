/**
 * Keeps what is under the pointer where it is after a tick on the timeline.
 * A thing that is done leaves the bar over it, and all below would move up:
 * the next ring then lies under a pointer that has not moved, and a second
 * click, meant to take the tick back, marks a letter as sent.
 */
import { useLayoutEffect, useRef } from 'react'

export const TIMELINE = 'data-timeline'

/** For the box over the timeline: it gets lower only once the pointer has
 *  left the timeline. */
export function useSteady<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const before = useRef(0) // px
  useLayoutEffect(() => {
    const box = ref.current
    if (!box) return
    box.style.minHeight = ''
    const height = box.offsetHeight
    const timeline = document.querySelector(`[${TIMELINE}]`)
    if (height >= before.current || !timeline?.matches(':hover')) {
      before.current = height
      return
    }
    box.style.minHeight = `${before.current}px`
    const release = () => {
      box.style.minHeight = ''
      before.current = box.offsetHeight
    }
    timeline.addEventListener('pointerleave', release, { once: true })
    return () => timeline.removeEventListener('pointerleave', release)
  })
  return ref
}

const REST = 1500 // ms

let last: { of: string; at: number } | null = null

/** Rows also change places when one is done. Right after a tick a click on
 *  the ring of another thing is one that missed; from the keyboard it never
 *  is. `of`: the thing, the same before and after it is done. */
export function isMissed(of: string, isPointer: boolean): boolean {
  const now = Date.now()
  const missed =
    isPointer && last !== null && last.of !== of && now - last.at < REST
  if (!missed) last = { of, at: now }
  return missed
}
