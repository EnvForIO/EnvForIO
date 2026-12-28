/**
 * Where each row of the Library's list starts. A row is as high as its
 * title: one line or two. Which one is known before the row is drawn, by
 * measuring the title's text, so thousands of rows need no page of their own.
 */
import { useSyncExternalStore } from 'react'
import { useScaled } from '@/hooks/use-scaled'
import type { LibraryRow } from './library'

/** The start of every row and, last, the end of the list. */
export function tops(heights: number[]): number[] {
  const all = [0]
  for (const height of heights) all.push((all.at(-1) ?? 0) + height)
  return all
}

/** The row at `y`: the last one that starts at or above it. */
export function rowAt(starts: number[], y: number): number {
  let low = 0
  let high = starts.length - 2
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if ((starts[middle] ?? 0) <= y) low = middle
    else high = middle - 1
  }
  return Math.max(0, low)
}

// ---------------------------------------------------------------------------
// The width of a title

const pen = document.createElement('canvas').getContext('2d')
let widths = new Map<string, number>()
let font = ''

/** In px, in bold as when the row is chosen; kept, as measuring 5,000 takes a while. */
function widthOf(title: string, inFont: string): number {
  if (!pen) return Infinity // in tests: two lines
  if (inFont !== font) [font, widths, pen.font] = [inFont, new Map(), inFont]
  let width = widths.get(title)
  if (width === undefined) {
    width = pen.measureText(title).width
    widths.set(title, width)
  }
  return width
}

const onFonts = (listener: () => void) => {
  document.fonts?.addEventListener('loadingdone', listener)
  return () => document.fonts?.removeEventListener('loadingdone', listener)
}
const face = () => getComputedStyle(document.body).fontFamily

/** `room`: the width a title has, without the dot of its reading status. */
export function useRowTops(rows: LibraryRow[], room: number): number[] {
  const one = useScaled(60) // px: a line of title and the byline
  const two = useScaled(80)
  const size = useScaled(29) / 2 // `text-sm`; whole px would be too coarse
  const dot = useScaled(16)
  const family = useSyncExternalStore(onFonts, face)
  const inFont = `600 ${size}px ${family}`
  return tops(
    rows.map(row => {
      const free = room - (row.paper?.status ? dot : 0)
      // 2px to spare: a row too high looks odd, one too low hides the byline.
      return widthOf(row.title, inFont) + 2 <= free ? one : two
    })
  )
}
