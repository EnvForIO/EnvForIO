/**
 * How many words a note has, as Word counts them: what stands between spaces
 * is one, and in Chinese and Japanese every character is, its full-width
 * signs too. Korean has spaces.
 *
 * Not counted is what is no text of the note: the properties at the top,
 * blocks of code, formulas, addresses, citations, marks of footnotes and the
 * signs of Markdown. Words in `code` within a sentence belong to it.
 */
import { propertiesEnd } from '@/lib/note-properties'
import { bracketsAt, readingOf } from '../markdown/is-formula'
import { ENVIRONMENTS, signAt } from '../markdown/math-lines'
import { DEFINES, definitionsEnd } from '../math/macros'

/** Stands for a sign inside a word, as in **be**gin; it does not divide it. */
const NOTHING = '\u0001'

const nothing = (text: string) => NOTHING.repeat(text.length)
const spaces = (text: string) => text.replace(/[^\n]/g, ' ')

const COMMENT = /<!--[\s\S]*?-->/g
const FENCE =
  /^([\s>]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)*)(`{3,}(?!.*`)|~{3,}).*(?:\n(?![\s>]*\2[`~]*[ \t]*$).*)*(?:\n.*)?/gm
const FORMULA =
  /\$\$[\s\S]+?\$\$(?:[ \t]*\{#eq:[^{}\n]*\})?|\$[^\s$](?:[^$\n]*[^\s$\\])?\$(?!\d)/g
/** LaTeX's own. */
const ENVIRONMENT = new RegExp(
  String.raw`\\begin\{(${ENVIRONMENTS})\}[\s\S]*?\\end\{\1\}`,
  'g'
)
/** What begins a line: signs of lists, quotes, headings, a footnote's text. */
const LINE_SIGNS =
  /^[ \t>]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)*(?:#{1,6}[ \t]+|\[\^[^\s\]]+\]:)?/gm
const RULER =
  /^[ \t>]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/gm
/** A picture's file, a citation, a footnote, an address. */
const AWAY =
  /!\[\[[^\]\n]*\]\]|\[[^[\]\n]*@[^[\]\n]*\](?![[(])|(?<![\p{L}\p{N}@./\\])-?@(?:\{[^{}\n]+\}|[\p{L}\p{N}_][\p{L}\p{N}_:.#$%&\-+?<>~/]*)|\[\^[^\s\]]+\]|<?(?:https?|mailto):[^\s>)]+>?/gu
const LABELLED = /\[\[[^\]|\n]+\|(?=[^\]\n]+\]\])/g
const ADDRESS = /\]\([^()\n]*(?:\([^()\n]*\)[^()\n]*)*\)/g
const SIGNS =
  /\*\*|__|~~|==|`+|\*|(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])|!?\[\[?|\]\]?|\^\[/gu

/** `\( a \)` and `\[ a \]`, unless they are words in brackets; definitions. */
function withoutTex(text: string): string {
  if (!text.includes('\\')) return text
  let left = ''
  let at = 0
  const leave = (from: number, to: number) => {
    left += text.slice(at, from) + spaces(text.slice(from, to))
    at = to
  }
  for (const { 0: sign, index } of text.matchAll(/\\[\\([a-zA-Z]/g)) {
    if (index < at || sign === '\\\\') continue
    if (/[a-zA-Z]/.test(sign)) {
      if (text.slice(index, index + 25).search(DEFINES) !== 0) continue
      const line = text.slice(text.lastIndexOf('\n', index) + 1, index)
      if (/[^\s>]/.test(line)) continue
      const size = definitionsEnd(text.slice(index, index + LONGEST))
      if (size > 0) leave(index, index + size)
      continue
    }
    const inLine = bracketsAt(text, index)
    if (inLine) {
      if (inLine.reading !== 'text') leave(index, index + inLine.length)
      continue
    }
    const size = sign === '\\[' ? linesOfTex(text, index) : 0
    if (size > 0) leave(index, index + size)
  }
  return left + text.slice(at)
}
const LONGEST = 2000 // characters

/** How long a `\[ … \]` over several lines is; 0 when it is no formula. */
function linesOfTex(text: string, at: number): number {
  const rest = text.slice(at + 2).split(/\n[\s>]*\n/, 1)[0] ?? ''
  const end = signAt(rest, '\\]')
  const isFormula =
    end > 0 && readingOf(rest.slice(0, end), 'lines') === 'formula'
  return isFormula ? end + 4 : 0
}

/**
 * The text with everything that does not count taken out, and every letter
 * at its old place: so a part of it can be counted for a selection.
 */
export function countable(text: string): string {
  const top = propertiesEnd(text)
  const plain = (spaces(text.slice(0, top)) + text.slice(top))
    .replace(COMMENT, spaces)
    .replace(FENCE, spaces)
    .replace(ENVIRONMENT, spaces)
    .replace(FORMULA, spaces)
  return withoutTex(plain)
    .replace(RULER, spaces)
    .replace(LINE_SIGNS, spaces)
    .replace(AWAY, spaces)
    .replace(LABELLED, spaces)
    .replace(ADDRESS, spaces)
    .replace(SIGNS, nothing)
    .replaceAll('|', ' ')
}

/** Characters that count one by one, with the full-width signs. */
const SINGLE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3001-\u303f\u30fb\u30fc\uff01-\uff5e\uff61-\uff9f]/gu
const WORD = /[^\s]*[\p{L}\p{N}][^\s]*/gu

export function countWords(text: string): number {
  let single = 0
  const others = text.replaceAll(NOTHING, '').replace(SINGLE, () => {
    single++
    return ' '
  })
  return single + (others.match(WORD)?.length ?? 0)
}
