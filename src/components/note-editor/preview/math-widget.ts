/** Formulas set by KaTeX, in place of their source or below it. */
import { type EditorView, WidgetType } from '@codemirror/view'
import i18n from '@/i18n/config'
import type { Drawn } from '../math/drawable'
import { showLiveBlock } from '../math/live-preview'
import { drawnKey, macrosKey, renderDrawn, renderMath } from '../math/render'
import type { Macros } from '../math/macros'

/** What stands before the TeX of a formula. */
const OPENING = /^(?:\$\$?|\\[([]|\\begin\{[a-z]+\*?\}(?:\{\d+\})?)/

/** On the bar below a formula that is wider than the note. */
function isOnScrollbar(event: Event): boolean {
  const { target } = event
  return (
    event instanceof MouseEvent &&
    target instanceof HTMLElement &&
    target.scrollWidth > target.clientWidth &&
    event.clientY >= target.getBoundingClientRect().top + target.clientHeight
  )
}

/** A click puts the cursor in the source. */
function opensSource(box: HTMLElement, view: EditorView): void {
  box.addEventListener('mousedown', (event: MouseEvent) => {
    if (event.button !== 0 || isOnScrollbar(event)) return
    event.preventDefault()
    const from = view.posAtDOM(box)
    const start = view.state.sliceDoc(from, from + 60)
    const mark = OPENING.exec(start)?.[0].length ?? 0
    const anchor = from + mark + (start[mark] === '\n' ? 1 : 0)
    view.dispatch({ selection: { anchor } })
    view.focus()
  })
}

/** A formula within a line, at rest. */
export class FormulaWidget extends WidgetType {
  constructor(
    readonly tex: string,
    readonly display: boolean,
    readonly macros: Macros
  ) {
    super()
  }

  override eq(other: FormulaWidget): boolean {
    return (
      other.tex === this.tex &&
      other.display === this.display &&
      isSame(this.tex, this.macros, other.macros)
    )
  }

  override toDOM(view: EditorView): HTMLElement {
    const box = document.createElement(this.display ? 'div' : 'span')
    box.className = this.display ? 'note-formula-block' : 'note-formula'
    const { html, error } = renderMath(this.tex, this.display, this.macros)
    if (error === null)
      box.innerHTML = html // KaTeX's own output
    else {
      box.classList.add('note-formula-broken')
      box.textContent = this.tex
      box.title = error
    }
    opensSource(box, view)
    return box
  }

  override ignoreEvent(event: Event): boolean {
    return event.type !== 'mousedown' || isOnScrollbar(event)
  }
}

const isSame = (tex: string, a: Macros, b: Macros) =>
  a === b || macrosKey(tex, a) === macrosKey(tex, b)

const isSameDrawn = (a: Drawn, b: Drawn) =>
  a === b || (a.key === b.key && drawnKey(a) === drawnKey(b))

/** A formula on lines of its own, at rest. */
export class FormulaBlockWidget extends WidgetType {
  constructor(readonly drawn: Drawn) {
    super()
  }

  override eq(other: FormulaBlockWidget): boolean {
    return isSameDrawn(this.drawn, other.drawn)
  }

  override get estimatedHeight(): number {
    return 60 + 30 * (this.drawn.scan.source.split('\\\\').length - 1) // px
  }

  override toDOM(view: EditorView): HTMLElement {
    const box = document.createElement('div')
    box.className = 'note-formula-block'
    const { html, error } = renderDrawn(this.drawn)
    if (error === null)
      box.innerHTML = html // KaTeX's own output
    else {
      const source = document.createElement('div')
      source.className = 'note-formula-source'
      source.textContent = this.drawn.scan.source
      const why = document.createElement('div')
      why.className = 'note-live-note'
      why.textContent = i18n.t('math.cannotDraw', { reason: error })
      box.append(source, why)
    }
    opensSource(box, view)
    return box
  }

  override ignoreEvent(event: Event): boolean {
    return event.type !== 'mousedown' || isOnScrollbar(event)
  }
}

/** A formula as it looks now, below the source being edited. */
export class FormulaPreview extends WidgetType {
  constructor(readonly drawn: Drawn) {
    super()
  }

  override eq(other: FormulaPreview): boolean {
    return isSameDrawn(this.drawn, other.drawn)
  }

  override toDOM(): HTMLElement {
    const box = document.createElement('div')
    box.className = 'note-live note-live-block'
    showLiveBlock(box, this.drawn)
    return box
  }

  // Redrawn in the same box, so a slip keeps the last good picture.
  override updateDOM(dom: HTMLElement): boolean {
    if (!dom.classList.contains('note-live-block')) return false
    showLiveBlock(dom, this.drawn)
    return true
  }
}
