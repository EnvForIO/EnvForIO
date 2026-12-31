/**
 * Something in the editor that the page around it shows, such as the outline:
 * the page subscribes and is told when it is another. No CodeMirror in here,
 * so the page can use it without loading that.
 */
import { useSyncExternalStore } from 'react'

export interface Watching<T> {
  get: () => T
  subscribe: (listener: () => void) => () => void
}

export class Watched<T> implements Watching<T> {
  private readonly listeners = new Set<() => void>()
  constructor(
    private value: T,
    /** Somebody looks now, and nobody did. */
    private readonly onFirst?: () => void
  ) {}

  get isWatched(): boolean {
    return this.listeners.size > 0
  }

  get = (): T => this.value
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    if (this.listeners.size === 1) this.onFirst?.()
    return () => void this.listeners.delete(listener)
  }
  set(value: T): void {
    if (value === this.value) return
    this.value = value
    this.listeners.forEach(listener => listener())
  }
}

const never = () => () => undefined

/** What it is now; null as long as there is no editor. */
export const useWatched = <T>(watched: Watching<T> | undefined): T | null =>
  useSyncExternalStore(watched?.subscribe ?? never, () =>
    watched ? watched.get() : null
  )
