/**
 * One line of a Markdown table as text: where its cells are, and what a piece
 * of text has to look like inside one.
 *
 * A bar ends a cell unless a backslash stands before it, also in code and in
 * formulas: that is GitHub's rule, and the parser's (`parseRow` in
 * @lezer/markdown), which this has to agree with.
 */

export interface Cell {
  /** What is written in it; for an empty cell the place to write at. */
  from: number
  to: number
  /** From bar to bar, with the spaces around the text. */
  start: number
  end: number
}

/** All positions count from the start of the line. */
export interface Row {
  cells: Cell[]
  /** Behind the marks of a list or quote. */
  start: number
  end: number
  /** Whether it begins and ends with a bar. */
  opens: boolean
  closes: boolean
}

/** Whether the character at `pos` has a backslash of its own before it. */
export function isEscaped(text: string, pos: number): boolean {
  let signs = 0
  while (text[pos - 1 - signs] === '\\') signs++
  return signs % 2 === 1
}

function cellIn(text: string, start: number, end: number): Cell {
  let from = start
  let to = end
  while (from < to && /[ \t]/.test(text.charAt(from))) from++
  while (to > from && /[ \t]/.test(text.charAt(to - 1))) to--
  // "a\ |": the backslash takes the space after it along.
  if (to < end && to > from && isEscaped(text, to)) to++
  // Empty: behind one space, if there is another one to stand before.
  if (from === to) from = to = start + (end - start > 1 ? 1 : 0)
  return { from, to, start, end }
}

export function rowOf(text: string, start: number): Row {
  const cells: Cell[] = []
  const end = Math.max(start, text.trimEnd().length)
  let at = start
  let opens = false
  let closes = false
  for (let i = start; i < end; i++) {
    const sign = text[i]
    if (sign === '\\') i++
    else if (sign === '|') {
      const isFirst = cells.length === 0 && !opens
      if (isFirst && text.slice(start, i).trim() === '') opens = true
      else {
        cells.push(cellIn(text, at, i))
        closes = i === end - 1
      }
      at = i + 1
    }
  }
  if (!closes && at < end) cells.push(cellIn(text, at, text.length))
  return { cells, start, end, opens, closes }
}

// ---------------------------------------------------------------------------
// Alignment

export type Align = 'none' | 'start' | 'center' | 'end'

export function alignments(delimiter: string): Align[] {
  return rowOf(delimiter, 0).cells.map(({ from, to }) => {
    const left = delimiter[from] === ':'
    const right = delimiter[to - 1] === ':'
    if (right) return left ? 'center' : 'end'
    return left ? 'start' : 'none'
  })
}

/** The part of the |---| line for one column, `width` long if it can be. */
export function dashes(align: Align, width: number): string {
  const left = align === 'start' || align === 'center' ? ':' : ''
  const right = align === 'end' || align === 'center' ? ':' : ''
  const signs = left.length + right.length
  return left + '-'.repeat(Math.max(3, width) - signs) + right
}

// ---------------------------------------------------------------------------
// Text

/**
 * `text` as it can stand in a cell: on one line, and with its bars escaped.
 * `before` is what stands before it there, as that may end in a backslash.
 */
export function forCell(text: string, before = ''): string {
  let made = before
  for (const sign of text.replace(/[ \t]*(?:\r\n?|\n)\s*/g, ' ')) {
    if (sign === '|' && !isEscaped(made, made.length)) made += '\\'
    made += sign
  }
  return made.slice(before.length)
}

/** Would begin something else than a row if no bar stood before it. */
export const OTHER_BLOCK = /^\s*(?:[#>+*`~$<=-]|\d+[.)])/

/** What a cell says, without what only the table needs. */
export const fromCell = (text: string): string => text.replaceAll('\\|', '|')

// Letters two columns wide in a fixed-width font, as in an editor for code.
const WIDE =
  /[\u1100-\u115f\u2e80-\u303e\u3041-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{1f300}-\u{1faff}\u{20000}-\u{3fffd}]/u

/** How many columns a text takes there. */
export function widthOf(text: string): number {
  let width = 0
  for (const sign of text) width += WIDE.test(sign) ? 2 : 1
  return width
}
