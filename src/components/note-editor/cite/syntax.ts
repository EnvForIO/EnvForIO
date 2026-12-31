/**
 * Citations in Pandoc's notation, and the parser's part of it:
 * `[@a; see @b, p. 4]`, `[-@a]`, `@a [p. 4]` and `@eq:limit`. The same rules
 * as `domain/notes/cites.rs`, which says where they differ from Pandoc's;
 * both are tested with `cite_cases.json`.
 *
 * Also LaTeX's `\eqref{eq:limit}` and `\ref{eq:limit}`, which refer to an
 * equation by any name it has.
 */
import type { InlineContext, MarkdownConfig } from '@lezer/markdown'

export interface CitePart {
  key: string
  /** The place of `@key` in the text. */
  from: number
  to: number
  before: string // "see"
  after: string // "p. 4"
  isYearOnly: boolean
  /** Not Pandoc's, but LaTeX's: then `key` is the name in it. */
  command?: 'eqref' | 'ref'
}

export interface Cite {
  from: number
  to: number
  /** `[@a]`; else the names are a part of the sentence. */
  isBracketed: boolean
  parts: CitePart[]
}

const LONGEST = 2000 // characters between brackets
const HAN = '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}'
const SIGN = String.raw`[:.#$%&\-+?<>~\/]`

// One sign may stand between two letters: "a.b", not "a..b" or "a.".
const KEY = new RegExp(
  String.raw`(?:\{([^{}\n]+)\}|([\p{L}\p{N}_](?:[\p{L}\p{N}_]|${SIGN}(?=[\p{L}\p{N}_]))*))`,
  'uy'
)
const PLAIN = `(?![${HAN}])[\\p{L}\\p{N}_]`
/** Not in brackets: ends before a Chinese character, unless it begins so. */
const KEY_IN_TEXT = new RegExp(
  String.raw`(?:\{([^{}\n]+)\}|(${PLAIN}(?:${PLAIN}|${SIGN}(?=${PLAIN}))*|[${HAN}](?:[\p{L}\p{N}_]|${SIGN}(?=[\p{L}\p{N}_]))*))`,
  'uy'
)
/** What stands before the `@` of an email address or in a path. */
const JOINED = new RegExp(`(?:(?![${HAN}])[\\p{L}\\p{N}_]|[@./\\\\])$`, 'u')

/** What pandoc-crossref counts; of these EnvForIO knows equations. */
export const isLabel = (key: string) => /^(?:eq|fig|tbl|sec|lst):/i.test(key)
export const isEquation = (key: string) => /^eq:/i.test(key)

const REFERENCE = /^\\(eqref|ref)\{\s*([^{}\n]*[^{}\s])\s*\}/

/** `\eqref{eq:limit}` at `at`. */
function referenceAt(text: string, at: number): Cite | null {
  const found = REFERENCE.exec(text.slice(at, at + LONGEST))
  const key = found?.[2]
  if (!found || key === undefined) return null
  const to = at + found[0].length
  const command = found[1] === 'ref' ? 'ref' : 'eqref'
  const said = { before: '', after: '', isYearOnly: false }
  const part = { key, from: at, to, ...said, command } as const
  return { from: at, to, isBracketed: false, parts: [part] }
}

function mayBegin(text: string, at: number): boolean {
  const before = text.slice(Math.max(0, at - 3), at)
  return !JOINED.test(before.replace(/-$/, ''))
}

const isInAddress = (text: string, at: number) =>
  /:\/\/\S*$/.test(text.slice(Math.max(0, at - LONGEST), at))

/** "2027-01-03": a day behind an `@`, as some write it in a to-do. */
const DAY = /^\d{4}-\d{1,2}-\d{1,2}$/

function keyAt(text: string, at: number, how: RegExp) {
  how.lastIndex = at + 1
  const found = how.exec(text)
  const key = found?.[1] ?? found?.[2]
  return key === undefined || DAY.test(key) ? null : { key, to: how.lastIndex }
}

/** `@key` as it has to be written for this key. */
export function written(key: string): string {
  const read = keyAt(`@${key}`, 0, KEY)
  return read?.to === key.length + 1 ? `@${key}` : `@{${key}}`
}

/** A key would go on with this: "@li2020" before "指出", ".5" or ":指出". */
const GOES_ON = new RegExp(`^${SIGN}?[\\p{L}\\p{N}_]`, 'u')
const LETTER_BEFORE = /[\p{L}\p{N}_]$/u
const IN_HAN_TEXT = new RegExp(
  `[${HAN}\\u3000-\\u303f\\uff00-\\uffef]\\s?$`,
  'u'
)

/**
 * `@key` so that Pandoc reads it between `before` and `behind`. It takes no
 * `@` behind a letter, so a space goes there; it has no other way. For the
 * end there are braces, `@{key}`: they stay right whatever is typed next, 指出
 * or a point, where a space would be left over before the point. In Chinese or
 * Japanese text they are always there, in English only where they are needed,
 * as the bare key reads best.
 */
export function writtenBetween(
  before: string,
  key: string,
  behind: string,
  isBracketed: boolean
): string {
  const space = LETTER_BEFORE.test(before) ? ' ' : ''
  const isOpenEnded = !isBracketed && IN_HAN_TEXT.test(before)
  const needsBraces = isOpenEnded || GOES_ON.test(behind)
  return space + (needsBraces ? `@{${key}}` : written(key))
}

/** Whether only EnvForIO reads this as a citation: "正如@li2020指出". */
export function runsOn(text: string, cite: Cite, part: CitePart): boolean {
  if (part.command) return false
  const start = part.isYearOnly ? part.from - 1 : part.from
  if (LETTER_BEFORE.test(text.slice(Math.max(0, start - 2), start))) return true
  if (cite.isBracketed || text[part.from + 1] === '{') return false
  return GOES_ON.test(text.slice(part.to, part.to + 3))
}

const PLACE = /^ ?\[([^[\]\n@]+)\](?![([:])/

export function citeInText(text: string, at: number): Cite | null {
  if (!mayBegin(text, at) || isInAddress(text, at)) return null
  const found = keyAt(text, at, KEY_IN_TEXT)
  if (!found) return null
  const place = PLACE.exec(text.slice(found.to, found.to + LONGEST))
  const said = place?.[1]?.trim() ?? ''
  const hasPlace = said !== '' && !said.startsWith('^')
  const isYearOnly = text[at - 1] === '-'
  return {
    from: isYearOnly ? at - 1 : at,
    to: found.to + (hasPlace ? (place?.[0].length ?? 0) : 0),
    isBracketed: false,
    parts: [
      {
        key: found.key,
        from: at,
        to: found.to,
        before: '',
        after: hasPlace ? said : '',
        isYearOnly,
      },
    ],
  }
}

function partOf(text: string, from: number, to: number): CitePart | null {
  const piece = text.slice(0, to)
  for (let at = from; (at = piece.indexOf('@', at)) >= 0; at++) {
    if (!mayBegin(text, at)) continue
    const found = keyAt(piece, at, KEY)
    if (!found) return null
    const isYearOnly = text[at - 1] === '-'
    return {
      key: found.key,
      from: at,
      to: found.to,
      before: text.slice(from, isYearOnly ? at - 1 : at).trim(),
      after: piece.slice(found.to).trim().replace(/^,/, '').trim(),
      isYearOnly,
    }
  }
  return null
}

export function citeInBrackets(text: string, at: number): Cite | null {
  if (/[[\\!]/.test(text[at - 1] ?? '')) return null
  const inner = /^\[([^[\]]*)\](?![[(])/.exec(
    text.slice(at, at + LONGEST + 2)
  )?.[1]
  if (!inner?.includes('@') || inner.includes('\n\n')) return null
  const parts: CitePart[] = []
  let from = at + 1
  for (const piece of inner.split(';')) {
    const part = partOf(text, from, from + piece.length)
    if (!part) return null
    parts.push(part)
    from += piece.length + 1
  }
  return { from: at, to: at + inner.length + 2, isBracketed: true, parts }
}

/** The citation that begins at `at`, with a `[`, a `-`, an `@` or a `\`. */
export function citeAt(text: string, at: number): Cite | null {
  if (text[at] === '\\') return referenceAt(text, at)
  if (text[at] === '[') return citeInBrackets(text, at)
  const sign = text[at] === '-' ? at + 1 : at
  return text[sign] === '@' ? citeInText(text, sign) : null
}

function parseCite(cx: InlineContext, next: number, pos: number): number {
  const isStart =
    next === 91 /* [ */ ||
    next === 64 /* @ */ ||
    (next === 92 /* \ */ && /[er]/.test(cx.slice(pos + 1, pos + 2))) ||
    (next === 45 /* - */ && cx.char(pos + 1) === 64)
  if (!isStart) return -1
  const cite = citeAt(cx.slice(cx.offset, cx.end), pos - cx.offset)
  if (!cite) return -1
  return cx.addElement(
    cx.elt('Citation', cite.from + cx.offset, cite.to + cx.offset)
  )
}

export const citeSyntax: MarkdownConfig = {
  defineNodes: [{ name: 'Citation' }],
  parseInline: [{ name: 'Citation', parse: parseCite, before: 'WikiLink' }],
}
