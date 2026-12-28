/**
 * A table drawn from its Markdown. Its rows are as tall as lines of text, and
 * its padding as tall as the |---| line, so that opening the source moves
 * nothing below. A click opens the source at that row.
 */
import { type EditorView, WidgetType } from '@codemirror/view'
import { inlineHtml } from './inline-dom'

/** Splits a row at its bars, but not at \| nor at one inside `code`. */
export function cells(row: string): string[] {
  const inner = row
    .trim()
    .replace(/^\|/, '')
    .replace(/(?<!\\)\|$/, '')
  const found = ['']
  for (const [piece] of inner.matchAll(/\\\||`[^`]*`|\||[^|\\`]+|./g)) {
    if (piece === '|') found.push('')
    else found[found.length - 1] += piece === '\\|' ? '|' : piece
  }
  return found.map(cell => cell.trim())
}

type Align = 'start' | 'center' | 'end'

export function alignments(delimiter: string): Align[] {
  return cells(delimiter).map(cell => {
    if (!cell.endsWith(':')) return 'start'
    return cell.startsWith(':') ? 'center' : 'end'
  })
}

export class TableWidget extends WidgetType {
  constructor(readonly source: string) {
    super()
  }

  override eq(other: TableWidget): boolean {
    return other.source === this.source
  }

  override get estimatedHeight(): number {
    return this.source.split('\n').length * 27 // px, a line of the editor
  }

  override toDOM(view: EditorView): HTMLElement {
    const box = document.createElement('div')
    box.className = 'note-table'
    const table = box.appendChild(document.createElement('table'))
    // In a quote, every line but the first still has its mark.
    const lines = this.source.split('\n')
    const rows = lines.map(line => line.replace(/^\s*(?:>\s?)+/, ''))
    const align = alignments(rows[1] ?? '')
    const columns = align.length
    rows.forEach((text, line) => {
      if (line === 1) return
      const row = table.insertRow()
      row.dataset['line'] = String(line)
      const values = cells(text)
      for (let i = 0; i < columns; i++) {
        const cell = document.createElement(line === 0 ? 'th' : 'td')
        cell.style.textAlign = align[i] ?? 'start'
        cell.append(inlineHtml(values[i] ?? ''))
        row.append(cell)
      }
    })
    box.addEventListener('mousedown', event => {
      const target = event.target as Element
      if (event.button !== 0 || target.closest('[data-target]')) return
      event.preventDefault()
      const line = Number(target.closest('tr')?.dataset['line'] ?? 0)
      const first = view.state.doc.lineAt(view.posAtDOM(box)).number
      view.dispatch({
        selection: { anchor: view.state.doc.line(first + line).to },
      })
      view.focus()
    })
    return box
  }

  override ignoreEvent(event: Event): boolean {
    // A press opens the source, or a link; its click then follows the link.
    return event.type !== 'mousedown' && event.type !== 'click'
  }
}
