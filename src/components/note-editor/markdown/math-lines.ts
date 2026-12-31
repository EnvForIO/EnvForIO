/**
 * Which lines begin and end a formula that has lines of its own:
 *
 * - `$$ … $$`, with a label behind it if it has one: `{#eq:limit}`
 * - LaTeX as in a paper: `\begin{align} … \end{align}` and its kin, also
 *   behind words on the same line, and `\[ … \]`
 * - the definitions of commands, `\newcommand{\R}{\mathbb{R}}`
 *
 * Text that only names one is left alone: "\begin{align} is for more rows".
 * The same rules as `domain/notes/formulas/lines.rs`; both are tested with
 * `formula_cases.json`.
 */
import { definitionsEnd } from '../math/macros'
import { bracketsAt, readingOf } from './is-formula'

export type Opener = {
  /** What stands before the formula on its line, in characters. */
  before: number
  /** Of `$$` or `\begin{align}`. */
  size: number
} & (
  | { kind: 'dollars' }
  | { kind: 'definitions' }
  /** `isAll`: ends on the same line. */
  | { kind: 'brackets'; isAll: boolean }
  | { kind: 'environment'; name: string; isAll: boolean }
)

const NUMBERED = 'equation|align|gather|alignat|flalign|multline|eqnarray'
/** Their names, as a part of a pattern. */
export const ENVIRONMENTS = String.raw`(?:${NUMBERED})\*?|subequations`
const BEGIN = new RegExp(String.raw`^\\begin\{(${ENVIRONMENTS})\}`)

/** The end of a `$$` block: its last dollars, and the label if it has one. */
export const DOLLARS = /\$\$(?:[ \t]*(\{#eq:[^\s{}]+[^{}]*\}))?$/

/** A definition that is longer than this never ends. */
export const MOST_LINES = 50

/** Where `sign`, such as `\]`, is in TeX, or -1: not in a comment, and not the
 *  end of `\\]`. */
export function signAt(tex: string, sign: string): number {
  for (let i = 0; i < tex.length; i++) {
    if (tex[i] === '%') {
      const end = tex.indexOf('\n', i)
      if (end < 0) return -1
      i = end
    } else if (tex[i] === '\\') {
      if (tex.startsWith(sign, i)) return i
      i++
    }
  }
  return -1
}

/** Nothing, or only a comment. */
export const isBlank = (tex: string) => /^\s*(?:%.*)?$/.test(tex)

const TWO_WORDS = /^[\s:,;.(—–-]*\p{L}{2,}\s+\p{L}{2,}/u
const HAN_WORDS =
  /^[\s:,;.(—–-]*[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]{2}/u

/** Whether a line behind `\begin{align}` is a sentence and no formula. */
export function isProse(tex: string): boolean {
  const text = tex
    .replace(/(?<!\\)%.*$/, '')
    .replace(/\\(?:begin|end)\{[^{}]*\}/g, '')
    .replace(/^\s*\{\d+\}/, '')
  if (TWO_WORDS.test(text) || HAN_WORDS.test(text)) return true
  return /\p{L}{3,}/u.test(text) && !/[\\&=^_$+<>]/.test(text)
}

/** What begins a line of another kind: no words stand before a formula. */
const OTHER =
  /^(?:#{1,6}(?:\s|$)|>|[-*+](?:\s|$)|\d{1,9}[.)](?:\s|$)|```|~~~|<|\||\[\^[^\]\s]+\]:)/

/** Where the first `\begin{align}` behind words is; not one in code, in
 *  another formula, a link or a table. -1 without one. */
function beginBehind(line: string): number {
  if (!line.includes('\\begin{') || OTHER.test(line)) return -1
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '|') return -1
    if (c === '\\') {
      if (i > 0 && BEGIN.test(line.slice(i, i + 40))) return i
      i += (bracketsAt(line, i)?.length ?? 2) - 1
    } else if (c === '`') {
      const ticks = /^`+/.exec(line.slice(i))?.[0] ?? '`'
      const close = line.slice(i + ticks.length).search(sameTicks(ticks.length))
      i += ticks.length - 1
      if (close >= 0) i += close + ticks.length
    } else if (c === '$') {
      const sign = line[i + 1] === '$' ? '$$' : '$'
      const close = line.indexOf(sign, i + sign.length)
      i = close < 0 ? i + sign.length - 1 : close + sign.length - 1
    } else if (line.startsWith('[[', i)) {
      const close = line.indexOf(']]', i)
      if (close > 0) i = close + 1
    }
  }
  return -1
}
const sameTicks = (count: number) =>
  new RegExp('(?<!`)' + '`'.repeat(count) + '(?!`)')

function environment(line: string, before: number): Opener | null {
  const text = line.slice(before)
  const name = BEGIN.exec(text)?.[1]
  if (!name) return null
  const size = name.length + 8 // \begin{}
  const inner = text.slice(size)
  const end = signAt(inner, `\\end{${name}}`)
  // Two of them before the end: the first one is only named.
  if (end >= 0 && inner.slice(0, end).includes(`\\begin{${name}}`)) return null
  const behind = end < 0 ? '' : inner.slice(end + name.length + 6)
  const isNamed = isProse(end < 0 ? inner : inner.slice(0, end))
  if (isNamed && (before > 0 || end < 0 || !isBlank(behind))) return null
  return { kind: 'environment', before, size, name, isAll: end >= 0 }
}

/**
 * `line` is one from its first sign on. An environment that does not end on
 * its line, and `\[`, need a look at the lines below: see `math-syntax.ts`.
 */
export function openerOf(line: string): Opener | null {
  const text = line.trimEnd()
  if (text.startsWith('$$')) {
    // `$$` alone, `$$ a`, or `$$ a $$`; not `$$a$$ and more text`.
    const close = text.indexOf('$$', 2)
    const isOne =
      close < 0 || (close > 2 && close === DOLLARS.exec(text)?.index)
    if (isOne) return { kind: 'dollars', before: 0, size: 2 }
  }
  const own = environment(text, 0)
  if (own) return own
  if (text.startsWith('\\[')) {
    const inner = text.slice(2)
    const end = signAt(inner, '\\]')
    if (end < 0) return { kind: 'brackets', before: 0, size: 2, isAll: false }
    const isAlone = !/[\p{L}\p{N}]/u.test(inner.slice(end + 2))
    if (isAlone && readingOf(inner.slice(0, end), 'alone') === 'formula')
      return { kind: 'brackets', before: 0, size: 2, isAll: true }
  }
  if (definitionsEnd(text) !== 0)
    return { kind: 'definitions', before: 0, size: 0 }
  const before = beginBehind(text)
  return before > 0 ? environment(text, before) : null
}

/** Whether this line, from its first sign on, begins another one like it. */
export const beginsAgain = (opener: Opener, line: string): boolean =>
  opener.kind === 'environment' && line.startsWith(`\\begin{${opener.name}}`)

/** A heading, or a block of code: no formula goes on behind these. */
export const beginsOther = (line: string) =>
  /^(?:#{1,6}(?:\s|$)|```|~~~)/.test(line)

/** Where the last sign of a formula is in a line of it, and its length. */
export function closerIn(
  opener: Opener,
  text: string
): { at: number; size: number } | null {
  if (opener.kind === 'dollars' || opener.kind === 'definitions') return null
  const sign = opener.kind === 'brackets' ? '\\]' : `\\end{${opener.name}}`
  const at = signAt(text, sign)
  return at < 0 ? null : { at, size: sign.length }
}
