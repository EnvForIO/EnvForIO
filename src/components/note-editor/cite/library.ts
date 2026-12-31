/**
 * Asks the database for the papers of the keys in the text, and again when a
 * sync or a correction may have changed them. It also reads the rest of a long
 * note, which the editor leaves until one scrolls there: the references and
 * the numbers count from all of it.
 */
import { forceParsing, syntaxTreeAvailable } from '@codemirror/language'
import { type EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { QueryObserver } from '@tanstack/react-query'
import { citationsQuery } from '@/api/citations'
import { queryClient } from '@/lib/query-client'
import { citesOf, setLibrary, type Library } from './state'

const REST = 120 // ms, a key that is being typed is no key yet
const AT_ONCE = 20 // ms of reading, then the window may draw

const observe = (keys: readonly string[]) =>
  new QueryObserver(queryClient, citationsQuery(keys))

export const library = ViewPlugin.fromClass(
  class {
    private readonly papers: ReturnType<typeof observe>
    private readonly stop: () => void
    private asking: ReturnType<typeof setTimeout> | undefined
    private reading: ReturnType<typeof setTimeout> | undefined

    constructor(readonly view: EditorView) {
      const { keys } = citesOf(view.state)
      this.papers = observe(keys)
      let last: unknown
      this.stop = this.papers.subscribe(({ data }) => {
        if (!data || data === last) return
        last = data
        this.tell(data)
      })
      const { data } = this.papers.getCurrentResult()
      if (data) {
        last = data
        this.tell(data) // known from before: at once
      }
      this.readOn()
    }

    /** Never while the view is being updated. */
    tell(data: Library): void {
      queueMicrotask(() => {
        if (this.view.dom.isConnected)
          this.view.dispatch({ effects: setLibrary.of(data) })
      })
    }

    readOn(): void {
      clearTimeout(this.reading)
      this.reading = setTimeout(() => {
        const { state } = this.view
        const { length } = state.doc
        if (syntaxTreeAvailable(state, length)) return
        if (!/@|\{#eq:/.test(state.doc.toString())) return
        forceParsing(this.view, length, AT_ONCE)
        this.readOn()
      }, REST)
    }

    update({ state, startState, docChanged }: ViewUpdate): void {
      const { keys } = citesOf(state)
      if (docChanged) this.readOn()
      if (keys === citesOf(startState).keys) return
      clearTimeout(this.asking)
      this.asking = setTimeout(
        () => this.papers.setOptions(citationsQuery(keys)),
        REST
      )
    }

    destroy(): void {
      clearTimeout(this.asking)
      clearTimeout(this.reading)
      this.stop()
    }
  }
)
