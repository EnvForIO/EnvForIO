/**
 * A formula as pieces that KaTeX can set. It gets every number from here, as
 * a `\tag*`, and only environments with a star: it numbers `align` by itself
 * through a counter of the page, which knows nothing of the rest of the note.
 *
 * What KaTeX does not have is put as near as it goes:
 * - `multline` as centred lines, `flalign` and `eqnarray` as `align`
 * - `subequations` as its formulas one below the other, with their words
 */
import type { Numbered, Sign } from './count'
import type { Macros, Refer } from './macros'
import { nested, scanOf, type Part, type Row, type Scan } from './scan'

export type Piece = { tex: string; sign: Sign | null } | { words: string }

export type References = ReadonlyMap<string, Sign>

/** A formula with all that decides how it looks. */
export interface Drawn {
  scan: Scan
  /** Null where only a piece of the note is shown. */
  numbers: Numbered | null
  macros: Macros
  references: References
  /** Differs when it looks different, but for the macros. */
  key: string
}

const none: References = new Map()

export function drawnOf(
  scan: Scan,
  macros: Macros,
  numbers: Numbered | null = null,
  references: References = none
): Drawn {
  const signs = numbers
    ? [...numbers.signs.flat(), numbers.whole].map(sign => said(sign))
    : []
  const refs = scan.refs.map(label => said(references.get(label) ?? null))
  const key = [scan.isOwn ? 'own' : '', scan.source, ...signs, ...refs]
  return { scan, numbers, macros, references, key: key.join('\u0000') }
}

/** "(3)", "" without a number. */
export const said = (sign: Sign | null): string =>
  !sign ? '' : sign.isBare ? sign.number : `(${sign.number})`

export const isBlankScan = (scan: Scan): boolean =>
  scan.parts.every(({ rows }) => rows.every(row => row.tex.trim() === ''))

const ENVIRONMENT: Record<string, string> = {
  align: 'align*',
  flalign: 'align*',
  eqnarray: 'align*',
  alignat: 'alignat*',
  gather: 'gather*',
}

/** `a &=& b` has a column for the sign; `align` has none. */
function withoutSecondBar(tex: string): string {
  let depth = 0
  let bars = 0
  for (let i = 0; i < tex.length; i++) {
    const c = tex[i]
    if (c === '\\') {
      if (tex.startsWith('\\begin', i)) depth++
      if (tex.startsWith('\\end', i)) depth--
      i++
    } else if (c === '{') depth++
    else if (c === '}') depth--
    else if (c === '&' && depth === 0 && ++bars === 2)
      return `${tex.slice(0, i)}{}${tex.slice(i + 1)}`
  }
  return tex
}

/** `\eqref{eq:a}` in a formula: the number, or LaTeX's two question marks. */
export const referTo =
  (references: References): Refer =>
  (label, inBrackets) => {
    const sign = references.get(label)
    const text = sign ? (inBrackets ? said(sign) : sign.number) : '??'
    return `\\text{${sign || !inBrackets ? text : '(??)'}}`
  }

const withReferences = (tex: string, references: References): string =>
  tex.replace(
    /\\(eq)?ref\s*\{([^{}\n]*)\}/g,
    (_, inBrackets: string | undefined, label: string) =>
      referTo(references)(label.trim(), inBrackets !== undefined)
  )

const ready = (row: Row, references: References) =>
  nested(withReferences(row.tex, references))

function rowsOf(
  { name, args, rows }: Part,
  signs: readonly (Sign | null)[],
  references: References
): string {
  const lines = rows.map((row, i) => {
    const tex = ready(row, references)
    const sign = said(signs[i] ?? null)
    const end = i === rows.length - 1 ? '' : `\\\\${row.gap}`
    const cells = name === 'eqnarray' ? withoutSecondBar(tex) : tex
    return `${cells}${sign ? `\\tag*{${sign}}` : ''}${end}`
  })
  const environment = ENVIRONMENT[name] ?? 'align*'
  return `\\begin{${environment}}${args}\n${lines.join('\n')}\n\\end{${environment}}`
}

export function piecesOf(drawn: Drawn): Piece[] {
  const { scan, numbers, references } = drawn
  const whole = numbers && !scan.isGroup ? numbers.whole : null
  return scan.parts.map((part, p): Piece => {
    // A tag is there without the note around it.
    const signs =
      numbers?.signs[p] ??
      part.rows.map(({ tag, isBare }) =>
        tag === null ? null : { number: tag, isBare }
      )
    const [first] = part.rows
    if (part.kind === 'words')
      return { words: withReferences(first?.tex ?? '', references) }
    if (part.kind === 'rows')
      return { tex: rowsOf(part, signs, references), sign: whole }
    const tex = first ? ready(first, references) : ''
    return {
      tex:
        part.name === 'multline'
          ? `\\begin{gathered}${tex}\\end{gathered}`
          : tex,
      sign: whole ?? signs[0] ?? null,
    }
  })
}

/** Only one row of a formula, for the card on a reference to it. */
export function rowAlone(drawn: Drawn, p: number, r: number): string {
  const part = drawn.scan.parts[p]
  const row = part?.rows[r]
  if (!part || !row) return ''
  const tex = ready(row, drawn.references)
  if (part.kind !== 'rows') return tex
  const cells = part.name === 'eqnarray' ? withoutSecondBar(tex) : tex
  return `\\begin{aligned}${cells}\\end{aligned}`
}

/** A formula within a line, where nothing has a number. */
export function inlineTex(tex: string, references: References = none): string {
  // Behind `{}` an environment is no longer a formula of its own.
  const [row] = scanOf(`{}${tex}`, false).parts[0]?.rows ?? []
  return row ? ready(row, references).slice(2) : tex
}
