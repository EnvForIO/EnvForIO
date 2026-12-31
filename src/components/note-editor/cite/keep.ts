/**
 * Tells the database which keys were written here, so that a key EnvForIO made
 * up stays its paper's for ever. Only what came with a change of the text:
 * a note that is only shown writes nothing. A key that the parser comes to only
 * now, further down, is not one that was written.
 */
import { syntaxTreeAvailable } from '@codemirror/language'
import type { EditorState } from '@codemirror/state'
import { ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { keepCitationKeys } from '@/api/citations'
import { citesOf } from './state'

const REST = 1000 // ms; half a key is none

export const keepKeys = ViewPlugin.fromClass(
  class {
    private readonly written = new Set<string>()
    private timer: ReturnType<typeof setTimeout> | undefined
    private there: readonly string[] = []
    /** Where the text was changed and not yet read since, and the keys there
     *  were before. */
    private fresh: { from: number; to: number }[] = []
    private known = new Set<string>()

    update({ state, startState, docChanged, changes }: ViewUpdate): void {
      const { keys } = citesOf(state)
      this.there = keys
      if (docChanged) {
        if (this.fresh.length === 0)
          this.known = new Set(citesOf(startState).keys)
        this.fresh = this.fresh.map(({ from, to }) => ({
          from: changes.mapPos(from, -1),
          to: changes.mapPos(to, 1),
        }))
        changes.iterChangedRanges((_fromA, _toA, from, to) =>
          this.fresh.push({ from, to })
        )
      }
      if (this.fresh.length > 0) this.look(state)
    }

    private look(state: EditorState): void {
      const end = Math.max(...this.fresh.map(({ to }) => to))
      if (!syntaxTreeAvailable(state, state.doc.lineAt(end).to)) return
      const { fresh, known } = this
      this.fresh = []
      for (const cite of citesOf(state).all)
        if (fresh.some(({ from, to }) => cite.from <= to && cite.to >= from))
          for (const { key } of cite.parts)
            if (!known.has(key)) this.written.add(key)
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
