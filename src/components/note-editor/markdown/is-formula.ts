/**
 * Whether what stands in `\( \)` or `\[ \]` is a formula, or words in
 * brackets. Markdown writes a bracket that means nothing as `\[`, and a page
 * from the web is full of them: "\[n = 20\] people", "\[--name=VALUE\]". In
 * doubt it is a text: a formula left as text costs a look, a text taken for a
 * formula loses its brackets.
 *
 * The same rules as `domain/notes/formulas/telling.rs`; both are tested with
 * `formula_cases.json`.
 */
import commands from '../../../../src-tauri/src/domain/notes/katex_commands.json'

/** 'maybe': only with a command that nobody knows but the note itself. */
export type Reading = 'formula' | 'maybe' | 'text'

/**
 * Where it stands: `\( \)`; `\[ \]` with other words on its line; alone on its
 * line; or over several lines.
 */
export type Place = 'round' | 'within' | 'alone' | 'lines'

const KNOWN = new Set(commands)

/** The commands in it, "frac" of `\frac`; not the "a" of `\\a`. */
export function commandsIn(tex: string): string[] {
  const found: string[] = []
  for (let i = 0; i < tex.length; i++) {
    if (tex[i] !== '\\') continue
    const name = /^[a-zA-Z]+/.exec(tex.slice(i + 1, i + 40))?.[0]
    if (name) found.push(name)
    i += name?.length ?? 1
  }
  return found
}

const LETTER = /[\p{L}\p{N}]/u

/** Without scripts such as `_i` and `^{max}`, and without `\,`. */
function bare(tex: string): string {
  let out = ''
  for (let i = 0; i < tex.length; i++) {
    const c = tex[i] ?? ''
    if (c === '\\') {
      out += ' '
      i++
    } else if (c !== '_' && c !== '^') out += c
    else if (tex[i + 1] === '{') {
      const end = tex.indexOf('}', i)
      if (end < 0) return out
      i = end
    } else if (LETTER.test(tex[i + 1] ?? '') && !LETTER.test(tex[i + 2] ?? ''))
      i++
    else out += c
  }
  return out
}

const ADDRESS = /:\/\/|www\.|\S@\S+\.\S/
const HAN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u
const TWO_WORDS = /^[\s:,;.(—–-]*\p{L}{2,}\s+\p{L}{2,}/u
const SIGN = /[=<>+*/^_|&]/

export function readingOf(tex: string, place: Place): Reading {
  if (tex.trim() === '') return 'text'
  const names = commandsIn(tex)
  if (names.some(name => KNOWN.has(name))) return 'formula'
  if (names.length > 0) return place === 'lines' ? 'formula' : 'maybe'
  if (place === 'within' || ADDRESS.test(tex) || HAN.test(tex)) return 'text'
  const text = bare(tex)
  const words = text.match(/[\p{L}\p{N}]+/gu) ?? []
  const isLong = (word: string) =>
    /\p{L}{3}/u.test(word) ||
    (/\p{L}/u.test(word) &&
      word.length > 2 &&
      !/^\p{N}+\p{L}{1,2}$/u.test(word))
  if (place === 'lines')
    return TWO_WORDS.test(text) || (words.some(isLong) && !SIGN.test(tex))
      ? 'text'
      : 'formula'
  if (words.some(isLong) || !/\p{L}/u.test(text)) return 'text'
  const long = words.filter(word => /\p{L}{2}/u.test(word)).length
  if (long > 1 && !SIGN.test(tex)) return 'text' // "is it"
  if (words.length > 1 || SIGN.test(tex)) return 'formula'
  return place === 'alone' || long > 0 ? 'text' : 'formula' // "[x]", "(ii)"
}

const LONGEST = 2000 // characters, so that a stray `\(` costs little

/** Words that run on into `\(`: a path or a pattern. Chinese has no spaces. */
const JOINED =
  /(?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[\p{L}\p{N}]|\\)$/u

/**
 * `\(a\)`, or `\[ \]` with other words on its line, at `at` in `text`: how
 * long it is, and what it is. `text` has one line, or ends with it.
 */
export function bracketsAt(
  text: string,
  at: number
): { length: number; reading: Reading } | null {
  const isSquare = text[at + 1] === '['
  if (text[at] !== '\\' || (!isSquare && text[at + 1] !== '(')) return null
  const isJoined = JOINED.test(text.slice(Math.max(0, at - 2), at))
  if (!isSquare && isJoined) return null
  const close = isSquare ? '\\]' : '\\)'
  // A backslash at the end of the line must not lead into the next one.
  const lineEnd = text.indexOf('\n', at)
  const end = Math.min(lineEnd < 0 ? text.length : lineEnd, at + LONGEST)
  for (let i = at + 2; i < end; i++) {
    if (text[i] !== '\\') continue
    if (text.startsWith(close, i)) {
      const reading = readingOf(
        text.slice(at + 2, i),
        isSquare ? 'within' : 'round'
      )
      return { length: i + 2 - at, reading }
    }
    i++
  }
  return null
}
