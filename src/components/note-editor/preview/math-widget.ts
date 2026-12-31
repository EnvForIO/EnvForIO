/** Formulas set by KaTeX, in place of their source or below it. */
import { type EditorView, WidgetType } from '@codemirror/view'
import { showLive } from '../math/live-preview'
import { renderMath } from '../math/render'

/** "(3)" at the right edge. */
function addNumber(box: HTMLElement, number: number): void {
  const formula = document.createElement('div')
  formula.append(...box.childNodes)
  const sign = document.createElement('span')
  sign.className = 'note-formula-number'
  sign.textContent = `(${number})`
  box.classList.add('note-formula-numbered')
  box.append(formula, sign)
}

/** A formula at rest. A click puts the cursor in its source. */
export class FormulaWidget extends WidgetType {
  constructor(
    readonly tex: string,
    readonly display: boolean,
    readonly number: number | null = null
  ) {
    super()
  }

  override eq(other: FormulaWidget): boolean {
    return (
      other.tex === this.tex &&
      other.display === this.display &&
      other.number === this.number
    )
  }

  override get estimatedHeight(): number {
    if (!this.display) return -1
    return 60 + 30 * (this.tex.split('\\\\').length - 1) // px
  }

  override toDOM(view: EditorView): HTMLElement {
    const box: HTMLElement = document.createElement(
      this.display ? 'div' : 'span'
    )
    box.className = this.display ? 'note-formula-block' : 'note-formula'
    const { html, error } = renderMath(this.tex, this.display)
    if (error === null)
      box.innerHTML = html // KaTeX's own output
    else {
      box.classList.add('note-formula-broken')
      box.textContent = this.tex
      box.title = error
    }
    if (this.number !== null) addNumber(box, this.number)
    box.addEventListener('mousedown', (event: MouseEvent) => {
      if (event.button !== 0) return
      event.preventDefault()
      const from = view.posAtDOM(box)
      const mark = view.state.sliceDoc(from, from + 2) === '$$' ? 2 : 1
      const inside = view.state.sliceDoc(from + mark, from + mark + 1)
      const anchor = from + mark + (inside === '\n' ? 1 : 0)
      view.dispatch({ selection: { anchor } })
      view.focus()
    })
    return box
  }

  override ignoreEvent(event: Event): boolean {
    return event.type !== 'mousedown'
  }
}

/** A $$ formula as it looks now, below the source being edited. */
export class FormulaPreview extends WidgetType {
  constructor(readonly tex: string) {
    super()
  }

  override eq(other: FormulaPreview): boolean {
    return other.tex === this.tex
  }

  override toDOM(): HTMLElement {
    const box = document.createElement('div')
    box.className = 'note-live note-live-block'
    showLive(box, this.tex, true)
    return box
  }

  // Redrawn in the same box, so a slip keeps the last good picture.
  override updateDOM(dom: HTMLElement): boolean {
    if (!dom.classList.contains('note-live-block')) return false
    showLive(dom, this.tex, true)
    return true
  }
}
