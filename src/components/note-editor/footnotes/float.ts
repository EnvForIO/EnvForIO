/**
 * A box over the page beside something in the text, for the card and for the
 * field of a footnote. It lies in the body, not in the editor: there the
 * edges of a pane would cut it, and keys and right clicks in it would be the
 * editor's.
 */
import { place } from '@/components/ui/floating'

const GAP = 6 // px

export interface Float {
  box: HTMLElement
  close(): void
}

/** `anchor` is asked again while the page scrolls; null keeps the place. */
export function floatBeside(
  anchor: () => DOMRect | null,
  className: string,
  ...content: Node[]
): Float {
  const box = document.createElement('div')
  box.className = `note-float ${className}`
  box.append(...content)
  document.body.append(box)
  const put = () => {
    const beside = anchor()
    if (!beside) return
    const { left, top } = place(
      beside,
      { width: box.offsetWidth, height: box.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
      GAP,
      'start'
    )
    box.style.left = `${left}px`
    box.style.top = `${top}px`
  }
  put()
  const options = { capture: true, passive: true }
  document.addEventListener('scroll', put, options)
  window.addEventListener('resize', put)
  const sized = 'ResizeObserver' in window ? new ResizeObserver(put) : undefined
  sized?.observe(box)
  return {
    box,
    close() {
      document.removeEventListener('scroll', put, options)
      window.removeEventListener('resize', put)
      sized?.disconnect()
      box.remove()
    },
  }
}
