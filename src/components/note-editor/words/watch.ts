/**
 * The number of words for the bar: of the note, and of what is selected.
 * Counted when the typing rests, and only while somebody shows it.
 */
import type { Extension, Text } from '@codemirror/state'
import { type EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import type { WordCount } from '../host'
import { Watched } from '../watched'
import { countable, countWords } from './count'

const AFTER_TYPING = 400 // ms
const AFTER_SELECTING = 80 // ms

class Counter {
  readonly shown = new Watched<WordCount | null>(null, () => this.later(0))
  private timer: ReturnType<typeof setTimeout> | undefined
  private last: { doc: Text; text: string; all: number } | null = null

  constructor(private readonly view: EditorView) {}

  update({ docChanged, selectionSet }: ViewUpdate): void {
    if (docChanged) this.later(AFTER_TYPING)
    else if (selectionSet) this.later(AFTER_SELECTING)
  }

  destroy(): void {
    clearTimeout(this.timer)
  }

  private later(ms: number): void {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      if (this.view.dom.isConnected && this.shown.isWatched) this.count()
    }, ms)
  }

  private count(): void {
    const { doc, selection } = this.view.state
    if (this.last?.doc !== doc) {
      const text = countable(doc.toString())
      this.last = { doc, text, all: countWords(text) }
    }
    const { text, all } = this.last
    const selected = selection.ranges.reduce(
      (sum, { from, to }) => sum + countWords(text.slice(from, to)),
      0
    )
    const before = this.shown.get()
    if (before?.all === all && before.selected === selected) return
    this.shown.set({ all, selected })
  }
}

const counter = ViewPlugin.fromClass(Counter)

export const wordCount: Extension = counter
export const wordsOf = (view: EditorView) => view.plugin(counter)?.shown
