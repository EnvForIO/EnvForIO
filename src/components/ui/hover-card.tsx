/**
 * A card with more about what the pointer rests on, for a group of things
 * that share one card: it opens after a short rest, goes with the pointer
 * from one to the next at once, and closes a moment after it left both the
 * thing and the card. It only shows; there is nothing to click in it.
 *
 * `useHoverCard` holds which one is open. Whoever uses it draws the content
 * from its own data, so an open card changes with it.
 */
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { Floating } from './floating'

const CLOSE_AFTER = 200 // ms, enough to move onto the card

interface Open {
  id: string
  anchor: Element
}

export function useHoverCard(openAfter = 300 /* ms */) {
  const [open, setOpen] = useState<Open | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const wait = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }
  const after = (ms: number, next: Open | null) => {
    wait()
    timer.current = setTimeout(() => setOpen(next), ms)
  }
  const show = (id: string, anchor: Element) => {
    wait()
    setOpen({ id, anchor })
  }
  const close = () => {
    wait()
    setOpen(null)
  }

  useEffect(() => wait, [])

  /** The pointer came onto a thing with a card, or left it. */
  const enter = (e: React.PointerEvent, id: string, anchor: Element) => {
    if (e.pointerType === 'touch' || e.buttons !== 0) return
    if (open) show(id, anchor)
    else after(openAfter, { id, anchor })
  }
  const leave = () => after(CLOSE_AFTER, null)

  // It stands beside its thing, which a scroll moves away.
  const isOpen = open !== null
  useEffect(() => {
    if (!isOpen) return
    const stop = () => setOpen(null)
    const early = { capture: true, passive: true }
    document.addEventListener('scroll', stop, early)
    window.addEventListener('blur', stop)
    return () => {
      document.removeEventListener('scroll', stop, early)
      window.removeEventListener('blur', stop)
    }
  }, [isOpen])

  return {
    open,
    show,
    enter,
    leave,
    stay: wait,
    close,
    /** For each thing that has a card. */
    pointAt: (id: string) => ({
      onPointerEnter: (e: React.PointerEvent) => enter(e, id, e.currentTarget),
      onPointerLeave: leave,
      onPointerDown: close,
    }),
    /** For the `HoverCard`. */
    onCard: {
      onPointerEnter: wait,
      onPointerLeave: leave,
    },
  }
}

/** React's events reach the parent also from here: it is not clicked. */
const keepIn = (e: React.SyntheticEvent) => e.stopPropagation()

export function HoverCard({
  className,
  ...props
}: React.ComponentProps<typeof Floating>) {
  return (
    <Floating
      align="start"
      onClick={keepIn}
      onPointerDown={keepIn}
      className={cn(
        'rounded-xl bg-popover p-3 text-popover-foreground shadow-md',
        className
      )}
      {...props}
    />
  )
}
