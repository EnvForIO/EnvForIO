/**
 * Which row of which formula has which number.
 *
 * LaTeX's rules, tried with pdfTeX (`domain/notes/formulas/numbers.rs` has the
 * same ones; both are tested with `equation_cases.json`):
 * - `equation` and `multline` have one number, `align` and the like one for
 *   each row, those with a star none
 * - `\nonumber` and `\notag` take it away, wherever they stand in the row
 * - `\tag{A}` is a name of its own, and no number is used up
 * - `\\` at the very end begins one more row, which is empty and has a number
 * - `subequations` uses up a number, 3, and those in it are 3a, 3b
 *
 * In `$$ … $$` and `\[ … \]` only what has a name has a number.
 */
import type { Scan } from './scan'

/** What stands at the right of a row: "(3)", or the word of its `\tag*`. */
export interface Sign {
  number: string // "3", "3a", or the tag as TeX
  isBare: boolean
}

/** Counts through a note; labels are known after they were met. */
export class Counter {
  private at = 0
  readonly labels = new Map<string, Sign>()

  next(): string {
    return String(++this.at)
  }
}

/** 0 is "a", 26 "aa". LaTeX itself stops at z. */
export function letter(n: number): string {
  const last = String.fromCharCode(97 + (n % 26))
  return n < 26 ? last : letter(Math.floor(n / 26) - 1) + last
}

export interface Numbered {
  /** For each part one for each row. */
  signs: (Sign | null)[][]
  /** Of the whole formula, for a `{#eq:name}` or `subequations`. */
  whole: Sign | null
  /** The labels that lead here, with their place among the rows. */
  labels: { label: string; sign: Sign; part: number; row: number }[]
}

/** `label`: that of `$$ … $$ {#eq:limit}`, which stands for all of it. */
export function numbersOf(
  scan: Scan,
  label: string | null,
  counter: Counter
): Numbered {
  const { labels } = counter
  const found: Numbered = { signs: [], whole: null, labels: [] }
  const name = (
    label: string | null,
    sign: Sign,
    part: number,
    row: number
  ) => {
    if (label === null || labels.has(label)) return
    labels.set(label, sign)
    found.labels.push({ label, sign, part, row })
  }
  if (label !== null) {
    found.signs = scan.parts.map(({ rows }) => rows.map(() => null))
    if (labels.has(label)) return found
    found.whole = { number: counter.next(), isBare: false }
    name(label, found.whole, 0, -1)
    return found
  }
  let parent = ''
  let below = 0
  if (scan.isGroup) {
    parent = counter.next()
    found.whole = { number: parent, isBare: false }
    name(scan.label, found.whole, 0, -1)
  }
  const next = () => (scan.isGroup ? parent + letter(below++) : counter.next())
  scan.parts.forEach((part, p) => {
    found.signs.push(
      part.rows.map((row, r) => {
        let sign: Sign | null = null
        if (part.kind === 'words' || row.isWords) return null
        if (row.tag !== null) sign = { number: row.tag, isBare: row.isBare }
        else if (row.isNumbered && !part.hasStar) {
          const isNamed = row.label !== null && !labels.has(row.label)
          if (scan.isOwn || isNamed) sign = { number: next(), isBare: false }
        }
        if (sign) name(row.label, sign, p, r)
        return sign
      })
    )
  })
  return found
}
