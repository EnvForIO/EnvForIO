/**
 * Tells the database which keys were written here, so that a key EnvForIO made
 * up stays its paper's for ever. Only what came with a change of the text:
 * a note that is only shown writes nothing.
 */
import { ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { keepCitationKeys } from '@/api/citations'
import { citesOf } from './state'

const REST = 1000 // ms; half a key is none

export const keepKeys = ViewPlugin.fromClass(
  class {
    private readonly written = new Set<string>()
    private timer: ReturnType<typeof setTimeout> | undefined
    private there: readonly string[] = []

    update({ state, startState, docChanged }: ViewUpdate): void {
      this.there = citesOf(state).keys
      const before = citesOf(startState).keys
      if (!docChanged || this.there === before) return
      const known = new Set(before)
      for (const key of this.there) if (!known.has(key)) this.written.add(key)
      clearTimeout(this.timer)
      if (this.written.size > 0)
        this.timer = setTimeout(() => this.tell(), REST)
    }

    private tell(): void {
      const keys = this.there.filter(key => this.written.has(key))
      this.written.clear()
      if (keys.length === 0) return
      keepCitationKeys(keys).catch((error: unknown) => {
        console.warn('citation keys not kept', error)
      })
    }

    destroy(): void {
      clearTimeout(this.timer)
      this.tell() // closed right after the last word
    }
  }
)
