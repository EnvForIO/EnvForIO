/**
 * The words the user has selected in the text of one review, and where the
 * button for them goes. Known once the mouse is let go, so
 * that nothing is under the pointer while it still selects.
 */
import { useEffect, useRef, useState } from 'react'
import { passageOf } from './passages'

interface Selected {
  quote: string
  left: number // px, in the box around the text
  top: number
}

const BUTTON = 168 // px, about as wide as the button gets

function selectedIn(own: HTMLElement): Selected | null {
  const selection = getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount === 0)
    return null
  const range = selection.getRangeAt(0).cloneRange()
  // A triple click also takes the start of what comes after the text.
  if (!own.contains(range.startContainer)) return null
  if (!own.contains(range.endContainer))
    range.setEnd(own, own.childNodes.length)

  const before = document.createRange()
  before.selectNodeContents(own)
  before.setEnd(range.startContainer, range.startOffset)
  const from = before.toString().length
  const text = own.textContent
  const quote = passageOf(text, from, from + range.toString().length)
  const end = [...range.getClientRects()].at(-1)
  if (quote === null || !end) return null
  const box = own.getBoundingClientRect()
  return {
    quote,
    left: Math.max(0, Math.min(end.right - box.left, box.width - BUTTON)),
    top: end.bottom - box.top + 4,
  }
}

/** Put `ref` on the element that has the text and nothing else, and
 *  `data-make-point` on the button. */
export function usePassage() {
  const ref = useRef<HTMLDivElement>(null)
  const [selected, setSelected] = useState<Selected | null>(null)

  useEffect(() => {
    const stop = new AbortController()
    let isDown = false
    const look = () => {
      if (!isDown && ref.current) setSelected(selectedIn(ref.current))
    }
    const on = (type: string, run: (e: Event) => void) =>
      document.addEventListener(type, run, {
        signal: stop.signal,
        capture: true,
      })
    on('pointerdown', e => {
      if ((e.target as Element).closest('[data-make-point]')) return
      isDown = true
      setSelected(null)
    })
    for (const type of ['pointerup', 'pointercancel'])
      on(type, () => {
        isDown = false
        setTimeout(look) // the browser lets go of an old selection first
      })
    on('selectionchange', look)
    return () => stop.abort()
  }, [])

  return { ref, selected }
}
