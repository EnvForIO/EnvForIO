/**
 * Where everything stands in a picture of code, in px before it is made
 * sharper. The picture is as wide as the longest line, up to 100 columns; a
 * longer line goes on below, indented further than it began.
 */
import type { TagStyle } from '@codemirror/language'
import type { Piece } from './coloured'

export const FONT = 14
export const ROW = 22
const PAD = 20 // around the code
const MARGIN = 32 // of the tinted ground around the block
const TITLE_GAP = 8
const TAB = 4 // columns, as in the editor
const MOST_COLUMNS = 100
const LEAST_COLUMNS = 24
/** More would be higher than a browser can draw at twice the size. */
export const MOST_ROWS = 350

export interface Options {
  title: string // '' for none
  hasNumbers: boolean
  isTinted: boolean
}

export interface Part {
  x: number
  text: string
  style: TagStyle | null
}

export interface Row {
  /** Of the line that begins here. */
  number: number | null
  parts: Part[]
  width: number
}

export interface Plan {
  rows: Row[]
  title: string
  isTinted: boolean
  width: number
  height: number
  /** Of the ground around the block. */
  margin: number
  /** Where the title and the numbers begin, from the left and the top. */
  edge: number
  /** Where the code begins, from the left and the top of the picture. */
  left: number
  top: number
  /** Where the line numbers end, or null. */
  numbersEnd: number | null
}

/** px that a text takes in the code font, or in the title's. */
export type Measure = (text: string, style: TagStyle | null | 'title') => number

const HAN = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]/u
const CLOSES = /^[，。、；：）」』】》〉！？,.;:)\]}]$/ // never first in a row
const signs = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

function rowsOf(line: Piece[], measure: Measure, room: number): Row[] {
  const space = measure(' ', null)
  const tab = TAB * space
  let row: Row = { number: null, parts: [], width: 0 }
  const rows = [row]
  let x = 0
  let hang = 0 // where the next rows of this line begin
  let isIndent = true

  const nextRow = () => {
    row = { number: null, parts: [], width: 0 }
    rows.push(row)
    x = hang
  }
  const put = (text: string, width: number, style: TagStyle | null) => {
    const last = row.parts.at(-1)
    // Together where they touch, for scripts whose letters join.
    if (last && last.style === style && last.x + widthOf(last) === x)
      last.text += text
    else row.parts.push({ x, text, style })
    x += width
    row.width = x
  }
  const widthOf = (part: Part) => measure(part.text, part.style)

  for (const { text, style } of line)
    for (const part of text.match(/\t|[^\S\t]+|\S+/g) ?? []) {
      if (part === '\t') {
        x = (Math.floor(x / tab + 0.001) + 1) * tab
        continue
      }
      const width = measure(part, style)
      if (part.trim() === '') {
        // Not at the start of a row that goes on.
        if (rows.length === 1 || row.parts.length > 0) x += width
        continue
      }
      if (isIndent) hang = Math.min(x + tab, room / 2)
      isIndent = false
      if (x + width <= room || (CLOSES.test(part) && x <= room)) {
        put(part, width, style)
        continue
      }
      // A word goes down as a whole; Chinese, and what is longer than a row,
      // goes on where the row ends.
      if (width <= room - hang && !HAN.test(part)) {
        nextRow()
        put(part, width, style)
        continue
      }
      for (const { segment } of signs.segment(part)) {
        const width = measure(segment, style)
        const stays = x + width <= room || (CLOSES.test(segment) && x <= room)
        if (!stays) nextRow()
        put(segment, width, style)
      }
    }
  return rows
}

function shortened(title: string, measure: Measure, room: number): string {
  if (measure(title, 'title') <= room) return title
  const letters = [...signs.segment(title)].map(({ segment }) => segment)
  while (letters.length > 1 && measure(`${letters.join('')}…`, 'title') > room)
    letters.pop()
  return `${letters.join('')}…`
}

/** `first`: the number of the first line. Null when it is too long. */
export function layOut(
  lines: Piece[][],
  first: number,
  { title, hasNumbers, isTinted }: Options,
  measure: Measure
): Plan | null {
  if (lines.length > MOST_ROWS) return null
  const column = measure('0', null)
  const room = MOST_COLUMNS * column
  const rows: Row[] = []
  for (const [i, line] of lines.entries()) {
    const length = line.reduce((sum, piece) => sum + piece.text.length, 0)
    if (length > MOST_ROWS * MOST_COLUMNS) return null
    const own = rowsOf(line, measure, room)
    if (own[0]) own[0].number = first + i
    rows.push(...own)
    if (rows.length > MOST_ROWS) return null
  }
  const digits = String(first + lines.length - 1).length
  const numbers = hasNumbers ? digits * column : 0
  const gutter = hasNumbers ? numbers + 2 * column : 0
  const name = shortened(title.trim(), measure, gutter + room)
  const code = Math.ceil(
    Math.max(
      LEAST_COLUMNS * column,
      name === '' ? 0 : measure(name, 'title') - gutter,
      ...rows.map(row => row.width)
    )
  )
  const margin = isTinted ? MARGIN : 0
  const edge = margin + PAD
  const top = edge + (name === '' ? 0 : ROW + TITLE_GAP)
  return {
    rows,
    title: name,
    isTinted,
    width: Math.ceil(2 * edge + gutter + code),
    height: top + rows.length * ROW + edge,
    margin,
    edge,
    left: edge + gutter,
    top,
    numbersEnd: hasNumbers ? edge + numbers : null,
  }
}
