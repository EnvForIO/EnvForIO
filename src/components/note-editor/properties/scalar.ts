/**
 * One value as YAML writes it, read and written. Only what is the same to
 * every YAML parser is read: Obsidian's knows other words for "true" and other
 * numbers than Pandoc's or Python's. What is not is left to the source.
 */

export type Style = 'plain' | 'single' | 'double'
export type ScalarKind = 'text' | 'number' | 'date' | 'checkbox' | 'empty'

/** A value where it stands, with its quotes. */
export interface Scalar {
  from: number
  to: number
  text: string
  style: Style
}

/** Where it stands: in `[a, b]` a comma ends it, as a name a colon does. */
export type Place = 'line' | 'flow' | 'name'

const ESCAPES: Record<string, string> = {
  '0': '\0',
  a: '\x07',
  b: '\b',
  t: '\t',
  n: '\n',
  v: '\v',
  f: '\f',
  r: '\r',
  e: '\x1b',
  ' ': ' ',
  '"': '"',
  '/': '/',
  '\\': '\\',
  N: '\x85',
  _: '\xa0',
  L: '\u2028',
  P: '\u2029',
}
// eslint-disable-next-line no-control-regex
const CONTROL = /[\x00-\x1f\x7f-\x9f\u2028\u2029\ufeff]/

function unescaped(text: string): string | null {
  let isKnown = true
  const read = text.replace(
    /\\(?:x([\da-f]{2})|u([\da-f]{4})|U([\da-f]{8})|(.))/gi,
    (all, two?: string, four?: string, eight?: string, sign?: string) => {
      const code = parseInt(two ?? four ?? eight ?? '', 16)
      // "\X41" is none: the letters x, u and U count as they are.
      const isCode = /^\\[xuU]/.test(all) && code <= 0x10ffff
      const said = isCode ? String.fromCodePoint(code) : ESCAPES[sign ?? '']
      isKnown &&= said !== undefined
      return said ?? ''
    }
  )
  return isKnown ? read : null
}

/** Whether YAML takes `text` for itself, without quotes. */
function isPlain(text: string, place: Place): boolean {
  if (text === '' || text !== text.trim() || CONTROL.test(text)) return false
  if (/^[,[\]{}#&*!|>'"%@`]|^[-?:](?:\s|$)/.test(text)) return false
  if (/:(?:\s|$)|\s#/.test(text) || /^(?:---|\.\.\.)/.test(text)) return false
  // Behind a space a quote looks like the beginning of another value.
  if (place === 'flow') return !/[,[\]{}]|^[-?:]|\s["']/.test(text)
  if (place === 'name') return !/^[-?:]|^<<$/.test(text)
  return true
}

const BOOLEAN = /^(?:true|True|TRUE|false|False|FALSE)$/
const NULL = /^(?:~|null|Null|NULL)$/
const NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/
/** A number to some or to all parsers, but written in another way. */
const ODD_NUMBER =
  /^[-+]?(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][-+]?\d+)?$|^[-+]?0[xob][\da-fA-F_]+$|^[-+]?\.(?:inf|nan)$/i
/** Text to one parser, and something else to an older one. */
const OLD_WORD = /^(?:y|n|yes|no|on|off)$|^[-+]?\d[\d_]*(?::\d+)+(?:\.\d*)?$/i

const OLD_SIGN = /^(?:=|<<)$/

export function isDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const day = new Date(`${text}T00:00:00Z`)
  return !isNaN(day.getTime()) && day.toISOString().startsWith(text)
}

/** What a value without quotes is; null when parsers differ about it. */
export function kindOf({ text, style }: Scalar): ScalarKind | null {
  if (style !== 'plain') return isDate(text) ? 'date' : 'text'
  if (text === '' || NULL.test(text)) return 'empty'
  if (BOOLEAN.test(text)) return 'checkbox'
  if (NUMBER.test(text)) return 'number'
  if (ODD_NUMBER.test(text)) return null
  return isDate(text) ? 'date' : 'text'
}

/** Reads `source`, which begins at `at` in the text and has no space around it. */
export function readScalar(
  source: string,
  at: number,
  place: Place
): Scalar | null {
  const range = { from: at, to: at + source.length }
  const double = /^"((?:[^"\\]|\\.)*)"$/.exec(source)?.[1]
  const single = /^'((?:[^']|'')*)'$/.exec(source)?.[1]
  if (double !== undefined) {
    const text = unescaped(double)
    if (text === null || CONTROL.test(text)) return null
    return { ...range, text, style: 'double' }
  }
  if (single !== undefined)
    return { ...range, text: single.replaceAll("''", "'"), style: 'single' }
  return isPlain(source, place)
    ? { ...range, text: source, style: 'plain' }
    : null
}

/** The value at the start of `source`, where a comment may follow; what is no
 *  value on one line is null. */
export function firstScalar(source: string, at: number): Scalar | null {
  const quoted = /^(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*')(?=\s*$|\s+#)/.exec(
    source
  )
  const end = source.search(/\s+#|\s*$/)
  return readScalar(quoted?.[0] ?? source.slice(0, end), at, 'line')
}

/** `text` as YAML, in the quotes there were if there were any. A number, a day
 *  and `true` stay without, so that they are what they look like. */
export function written(
  text: string,
  style: Style = 'plain',
  place: Place = 'line'
): string {
  const line = text.replace(/[\t\n\v\f\r\x85\u2028\u2029]+/g, ' ')
  // eslint-disable-next-line no-control-regex
  const clean = line.replace(/[\x00-\x1f\x7f-\x9f\ufeff]/g, '')
  if (style === 'single') return `'${clean.replaceAll("'", "''")}'`
  const isOdd =
    [NULL, ODD_NUMBER, OLD_WORD, OLD_SIGN].some(odd => odd.test(clean)) ||
    (place === 'flow' && clean.includes('?')) // Python's does not take it
  const isBare = isPlain(clean, place) && (NUMBER.test(clean) || !isOdd)
  if (style === 'plain' && isBare) return clean
  return `"${clean.replace(/[\\"]/g, String.raw`\$&`)}"`
}
