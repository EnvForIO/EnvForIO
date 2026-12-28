/**
 * For a list that can be thousands of rows long: how many of them are in the
 * page. Some at first, and more each time the element with `end` as its ref,
 * put after the last row, comes near the edge of what is in sight. `key` is
 * what is listed: another list starts small again.
 */
import { useState } from 'react'

const NEAR = '1500px' // about two screens before the end

export function useGrowing(key: string, step: number) {
  const [grown, setGrown] = useState({ key, count: step })
  const count = grown.key === key ? grown.count : step

  // Another function after each growth, so an end still in sight is seen anew.
  const end = (element: HTMLElement | null) => {
    if (!element || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      ([entry]) =>
        entry?.isIntersecting && setGrown({ key, count: count + step }),
      // The lists scroll inside the page, where a rootMargin counts for
      // nothing. TypeScript does not know the other one yet.
      { scrollMargin: NEAR } as IntersectionObserverInit
    )
    observer.observe(element)
    return () => observer.disconnect()
  }
  return { count, end }
}
