/**
 * The outline as the page shows it beside the text: the headings, which one
 * the reader is at, and what is folded. `here` follows the cursor while one
 * writes, and what is at the top while one scrolls the cursor out of sight.
 *
 * Told a moment after the last key: a heading that is being typed is a new
 * outline with every letter.
 */
import type { Extension } from '@codemirror/state'
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { foldAll, hasOpen } from '../folding/commands'
import { foldsOf } from '../folding/folds'
import type { NoteOutline, OutlineHeading } from '../host'
import { Watched } from '../watched'
import { findSection, sectionAt, sectionsOf } from './sections'
import { headingsOf, linkToHeading } from '../headings/find'
import { flash } from './flash'

const REST = 120 // ms
const READ_AT = 80 // px below the top edge

const NONE: NoteOutline = { headings: [], here: null, canFold: false }

const isSame = (a: OutlineHeading, b: OutlineHeading | undefined) =>
  a.key === b?.key &&
  a.depth === b.depth &&
  a.todos === b.todos &&
  a.isAway === b.isAway

class OutlineWatch {
  readonly shown = new Watched<NoteOutline>(NONE)
  private timer: ReturnType<typeof setTimeout> | undefined
  private frame = 0
  private byCursor = false

  constructor(private readonly view: EditorView) {
    view.scrollDOM.addEventListener('scroll', this.onScroll, { passive: true })
    this.later(0)
  }

  update({ docChanged, selectionSet, state, startState }: ViewUpdate): void {
    if ((selectionSet || docChanged) && this.view.hasFocus) this.byCursor = true
    if (docChanged) this.later(REST)
    else if (selectionSet || foldsOf(state) !== foldsOf(startState))
      this.later(0)
  }

  destroy(): void {
    clearTimeout(this.timer)
    cancelAnimationFrame(this.frame)
    this.view.scrollDOM.removeEventListener('scroll', this.onScroll)
  }

  private later(ms: number): void {
    clearTimeout(this.timer)
    this.timer = setTimeout(this.tell, ms)
  }

  private readonly onScroll = (): void => {
    cancelAnimationFrame(this.frame)
    this.frame = requestAnimationFrame(this.tell)
  }

  /** Where one is: the cursor, or the first lines in sight. */
  private place(): number {
    const { view } = this
    const { head } = view.state.selection.main
    const { scrollTop, clientHeight } = view.scrollDOM
    if (this.byCursor) {
      const { top, bottom } = view.lineBlockAt(head)
      if (bottom > scrollTop && top < scrollTop + clientHeight) return head
      this.byCursor = false
    }
    return view.lineBlockAtHeight(scrollTop + READ_AT).from
  }

  private readonly tell = (): void => {
    const { view } = this
    if (!view.dom.isConnected) return
    const { state } = view
    const sections = sectionsOf(state.doc).filter(({ text }) => text !== '')
    const last = this.shown.get()
    if (sections.length < 2) return this.shown.set(NONE)
    const folds = foldsOf(state)
    const least = Math.min(...sections.map(({ level }) => level))
    let headings: readonly OutlineHeading[] = sections.map(section => ({
      key: section.key,
      text: section.text,
      depth: section.level - least,
      todos: section.todos,
      isAway: folds.some(f => section.from > f.from && section.from <= f.to),
    }))
    const isAsBefore =
      headings.length === last.headings.length &&
      headings.every((heading, i) => isSame(heading, last.headings[i]))
    if (isAsBefore) headings = last.headings
    const here = sectionAt(state.doc, this.place())?.key ?? null
    const canFold = hasOpen(state)
    if (isAsBefore && here === last.here && canFold === last.canFold) return
    this.shown.set({ headings, here, canFold })
  }
}

const watch = ViewPlugin.fromClass(OutlineWatch)

export const outline: Extension = [watch, flash.field]

export const outlineOf = (view: EditorView) => ({
  outline: view.plugin(watch)?.shown,
  /** The cursor goes along: one writes on where one has gone to. */
  goToSection(key: string): boolean {
    const section = findSection(view.state.doc, key)
    if (!section) return false
    view.dispatch({
      selection: { anchor: section.head },
      effects: [
        EditorView.scrollIntoView(section.from, { y: 'start', yMargin: 12 }),
      ],
      userEvent: 'select',
    })
    flash.show(view, section.from)
    view.focus()
    return true
  },
  /** What a link to it has behind the `#`; null when none can lead there. */
  linkToSection(key: string): string | null {
    const section = findSection(view.state.doc, key)
    const all = headingsOf(view.state)
    return linkToHeading(
      all,
      all.findIndex(({ from }) => from === section?.from)
    )
  },
  foldAll: (on: boolean) => foldAll(view, on),
})
