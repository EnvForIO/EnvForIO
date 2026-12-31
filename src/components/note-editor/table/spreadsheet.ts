/**
 * Cells on the clipboard, in the two forms spreadsheets write and read:
 * text with a tab between cells, and an HTML table.
 */
import { htmlTable } from '../paste/html-to-markdown'
import { inlineHtml } from '../preview/inline-dom'
import { type Align, forCell, fromCell } from './rows'

/** Rows of cells, each as Markdown that can stand in a table. */
export type Values = string[][]

const OWN = 'data-envforio' // our own HTML: its text is Markdown already

/** Text with tabs; a cell with a tab or a line break in it is in quotes. */
export function readTabs(text: string): Values {
  const rows: Values = [[]]
  let cell = ''
  let quoted = false
  const endCell = () => {
    rows.at(-1)?.push(cell.trim())
    cell = ''
  }
  const source = text.replace(/\r\n?/g, '\n').replace(/\n$/, '')
  for (let i = 0; i < source.length; i++) {
    const sign = source.charAt(i)
    if (quoted) {
      if (sign !== '"') cell += sign
      else if (source[i + 1] === '"') {
        cell += '"'
        i++
      } else quoted = false
    } else if (sign === '"' && cell === '') quoted = true
    else if (sign === '\t') endCell()
    else if (sign === '\n') {
      endCell()
      rows.push([])
    } else cell += sign
  }
  endCell()
  // A quote that is never closed was only a quote.
  if (quoted) return source.split('\n').map(line => line.split('\t'))
  return rows
}

const toMarkdown = (values: Values): Values =>
  values.map(row => row.map(cell => forCell(cell.replaceAll('\n', '<br>'))))

/**
 * The cells a copied `text` and its `html` hold, or null if they are none.
 * One line with a tab is a row only `inTable`; elsewhere it is a text.
 */
export function readCells(
  text: string,
  html: string,
  inTable = false
): Values | null {
  const fromText = text.includes('\t') ? readTabs(text) : null
  if (fromText && html.includes(OWN)) return toMarkdown(fromText)
  const fromHtml = html ? htmlTable(html) : null
  if (fromHtml) {
    // The HTML also has links and bold; the text is what a spreadsheet shows.
    const isSame =
      !fromText ||
      (fromText.length === fromHtml.length &&
        fromText.every((row, i) => row.length === fromHtml[i]?.length))
    return toMarkdown(isSame ? fromHtml : fromText)
  }
  // Code indented with tabs has them, too, but not the same number per line.
  const width = fromText?.[0]?.length ?? 0
  const isGrid = fromText?.every(row => row.length === width) && !html
  const isEnough = inTable || (fromText?.length ?? 0) > 1
  return fromText && isGrid && isEnough && !text.startsWith('\t')
    ? toMarkdown(fromText)
    : null
}

const NUMBER = /^[-+\u2212]?[\d.,\u00a0 ]*\d[\d.,]*\s?%?$/

/** Numbers stand at the end of their column. */
export const alignOf = (values: Values): Align[] =>
  Array.from({ length: Math.max(...values.map(row => row.length)) }, (_, i) => {
    const cells = values.slice(1).map(row => row[i] ?? '')
    const said = cells.filter(cell => cell !== '')
    return said.length > 0 && said.every(cell => NUMBER.test(cell))
      ? 'end'
      : 'none'
  })

// ---------------------------------------------------------------------------

function quoted(cell: string): string {
  return /["\t\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell
}

export const writeTabs = (values: Values): string =>
  values
    .map(row =>
      row
        .map(cell => quoted(fromCell(cell).replace(/<br\s*\/?>/gi, '\n')))
        .join('\t')
    )
    .join('\n')

/** The same with what a spreadsheet can show of links, bold and the rest. */
export function writeHtml(values: Values): string {
  const table = document.createElement('table')
  table.setAttribute(OWN, '')
  for (const cells of values) {
    const row = table.insertRow()
    for (const cell of cells) {
      const box = row.insertCell()
      cell.split(/<br\s*\/?>/i).forEach((line, i) => {
        if (i > 0) box.append(document.createElement('br'))
        box.append(inlineHtml(fromCell(line)))
      })
    }
  }
  // Drawn formulas are a heap of boxes elsewhere.
  for (const formula of table.querySelectorAll('.katex')) {
    const tex = formula.querySelector('annotation')?.textContent
    if (tex) formula.replaceWith(`$${tex}$`)
  }
  for (const link of table.querySelectorAll<HTMLElement>('[data-target]')) {
    const { target } = link.dataset
    const element = document.createElement(
      target && /^https?:/i.test(target) ? 'a' : 'span'
    )
    if (target && element instanceof HTMLAnchorElement) element.href = target
    element.append(...link.childNodes)
    link.replaceWith(element)
  }
  return table.outerHTML
}
