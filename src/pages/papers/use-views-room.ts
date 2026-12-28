/** Whether the Library has room for the collections beside list and paper. */
import { useEffect, useState } from 'react'
import { useScaled } from '@/hooks/use-scaled'
import { useWidth } from '@/hooks/use-width'

const PAPER = 420 // px a paper needs beside its list
const LIST_SHARE = 0.41 // the most a list gets, as `.pane-list` in frame.css

export function useViewsRoom() {
  const [box, setBox] = useState<HTMLElement | null>(null)
  const [width, setWidth] = useState(Infinity) // until it is measured
  const views = useWidth('collections')
  const list = useWidth('papers')
  const paper = useScaled(PAPER)
  useEffect(() => {
    if (!box) return
    const measure = () => setWidth(box.clientWidth)
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    return () => observer.disconnect()
  }, [box])
  const left = width - views - Math.min(list, width * LIST_SHARE)
  return { measured: setBox, hasRoom: width === Infinity || left >= paper }
}
