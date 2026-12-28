/**
 * A box beside something on the page: under it, or above where there is no
 * room, and always inside the window. For tips and cards that only show
 * something; what holds the focus is a `Popover`. It is placed again at each
 * render and when its own size changes.
 */
import { useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

const EDGE = 8 // px kept free at the window's edges

/** Where a box of `size` goes beside `anchor`. */
export function place(
  anchor: Pick<DOMRect, 'left' | 'top' | 'bottom' | 'width'>,
  size: { width: number; height: number },
  room: { width: number; height: number },
  gap: number,
  align: 'start' | 'center'
): { left: number; top: number } {
  const wanted =
    align === 'start'
      ? anchor.left
      : anchor.left + anchor.width / 2 - size.width / 2
  const left = Math.max(EDGE, Math.min(wanted, room.width - size.width - EDGE))
  const below = anchor.bottom + gap
  const above = anchor.top - gap - size.height
  const fits = below + size.height <= room.height - EDGE
  // Neither has room: the side with more of it, cut at the window's edge.
  const isBelow = fits || (above < EDGE && anchor.top < room.height / 2)
  const top = isBelow
    ? Math.min(below, Math.max(EDGE, room.height - size.height - EDGE))
    : Math.max(EDGE, above)
  return { left, top }
}

export function Floating({
  anchor,
  gap = 6,
  align = 'center',
  children,
  ...props
}: React.ComponentProps<'div'> & {
  anchor: Element
  gap?: number // px between the two
  align?: 'start' | 'center'
}) {
  const box = useRef<HTMLDivElement>(null)

  const put = () => {
    if (!box.current) return
    const { left, top } = place(
      anchor.getBoundingClientRect(),
      { width: box.current.offsetWidth, height: box.current.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
      gap,
      align
    )
    box.current.style.left = `${left}px`
    box.current.style.top = `${top}px`
  }
  useLayoutEffect(put)
  useEffect(() => {
    if (!box.current) return
    const sized = new ResizeObserver(put)
    sized.observe(box.current)
    return () => sized.disconnect()
  })

  return createPortal(
    <div ref={box} style={{ position: 'fixed', zIndex: 60 }} {...props}>
      {children}
    </div>,
    document.body
  )
}
