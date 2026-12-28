/**
 * Puts a page's own tabs or place into the window's top bar, so a page does
 * not need a header row of its own below it.
 */
import { useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

let place: HTMLElement | null = null
const listeners = new Set<() => void>()

/** The top bar's empty middle; `AppBar` renders it. */
export function BarPlace({ className }: { className?: string }) {
  return (
    <div
      data-tauri-drag-region
      className={className}
      ref={element => {
        place = element
        listeners.forEach(listener => listener())
      }}
    />
  )
}

export function BarSlot({ children }: { children: React.ReactNode }) {
  const target = useSyncExternalStore(
    listener => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => place
  )
  // Without a bar, in place: a page must not lose its controls.
  return target ? createPortal(children, target) : children
}
