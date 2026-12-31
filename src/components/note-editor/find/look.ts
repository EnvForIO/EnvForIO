/**
 * Marks what is found. A match in something drawn, such as a formula or the
 * address of a link, cannot be marked in it: then the whole is, and for the
 * one shown now the source opens (`preview/active.ts`).
 */
import type { Extension, Range as Placed } from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  type EditorView,
  ViewPlugin,
  type ViewUpdate,
} from '@codemirror/view'
import { syntaxTree } from '@codemirror/language'
import { foldsOf, outermost } from '../folding/folds'
import type { Range } from './pattern'
import { awayInTable } from '../table/tools'
import { sourceAround } from './source'
import { finding, firstFrom } from './state'

const found = Decoration.mark({ class: 'note-found' })
const now = Decoration.mark({ class: 'note-found note-found-now' })
// Around what is drawn in its place, so its ends belong to it.
const within = Decoration.mark({ class: 'note-found-in', inclusive: true })

/** Drawn over whole lines, where no mark can be put around. */
const BLOCKS = '.note-formula-block, .note-diagram'

class Marks {
  decorations: DecorationSet
  private covered: readonly Range[] = []
  /** The one shown now may be in a column that is not in sight. */
  private isNew = false

  constructor(private readonly view: EditorView) {
    this.decorations = this.build()
  }

  update({ state, startState, viewportChanged }: ViewUpdate): void {
    const value = state.field(finding)
    const before = startState.field(finding)
    if (!value.isOpen && !before.isOpen) return
    const isStale =
      value !== before ||
      viewportChanged ||
      syntaxTree(state) !== syntaxTree(startState)
    if (isStale) this.decorations = this.build()
    this.isNew ||=
      value.at >= 0 && value.hits[value.at] !== before.hits[before.at]
    this.view.requestMeasure({
      key: this,
      read: () => {
        const now = this.view.contentDOM.querySelector('.note-found-now')
        if (!now || !this.isNew) return null
        this.isNew = false
        return awayInTable(now.closest('.note-cell'))
      },
      write: away => {
        this.markBlocks()
        if (away?.by) away.box.scrollLeft += away.by
      },
    })
  }

  private build(): DecorationSet {
    // Not only what CodeMirror calls visible: that is without what is drawn.
    const { state, viewport } = this.view
    const away = outermost(foldsOf(state))
    const { hits, at } = state.field(finding)
    const marks: Placed<Decoration>[] = []
    const covered: Range[] = []
    this.covered = covered
    if (hits.length === 0) return Decoration.none
    let i = Math.max(0, firstFrom(hits, viewport.from))
    // One that begins before what is in sight.
    if (i > 0 && (hits[i - 1]?.to ?? 0) > viewport.from) i--
    for (; i < hits.length; i++) {
      const hit = hits[i]
      if (!hit || hit.from >= viewport.to) break
      if (away.some(({ from, to }) => hit.from >= from && hit.to <= to))
        continue
      const isNow = i === at
      marks.push((isNow ? now : found).range(hit.from, hit.to))
      const source = isNow ? null : sourceAround(state, hit)
      if (source) covered.push(source)
    }
    const { length } = state.doc
    let end = -1
    for (const { from, to } of covered) {
      if (from < end) continue // one formula with several
      end = Math.min(to, length)
      marks.push(within.range(from, end))
    }
    return Decoration.set(marks, true)
  }

  private markBlocks(): void {
    const { view, covered } = this
    for (const block of view.contentDOM.querySelectorAll(BLOCKS)) {
      const pos = covered.length > 0 ? view.posAtDOM(block) : -1
      const isIn = covered.some(({ from, to }) => pos >= from && pos <= to)
      block.classList.toggle('note-found-block', isIn)
    }
  }
}

/** After the previews: only then does a mark go around what they draw. */
export const foundLook: Extension = ViewPlugin.fromClass(Marks, {
  decorations: value => value.decorations,
})
