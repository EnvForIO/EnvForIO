/**
 * How many words a note has, as Word counts them: what stands between spaces
 * is one, and in Chinese and Japanese every character is, its full-width
 * signs too. Korean has spaces.
 *
 * Not counted is what is no text of the note: the properties at the top,
 * blocks of code, formulas, addresses, citations, marks of footnotes and the
 * signs of Markdown. Words in `code` within a sentence belong to it.
 */

/** Stands for a sign inside a word, as in **be**gin; it does not divide it. */
const NOTHING = '\u0001'

const nothing = (text: string) => NOTHING.repeat(text.length)
const spaces = (text: string) => text.replace(/[^\n]/g, ' ')

const PROPERTIES = /^---[ \t]*\n(?:[^\n]*\n)*?(?:---|\.\.\.)[ \t]*(?=\n|$)/
const COMMENT = /<!--[\s\S]*?-->/g
const FENCE =
  /^([\s>]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)*)(`{3,}(?!.*`)|~{3,}).*(?:\n(?![\s>]*\2[`~]*[ \t]*$).*)*(?:\n.*)?/gm
const FORMULA =
  /\$\$[\s\S]+?\$\$(?:[ \t]*\{#eq:[^{}\n]*\})?|\$[^\s$](?:[^$\n]*[^\s$\\])?\$(?!\d)/g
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

/**
 * The text with everything that does not count taken out, and every letter
 * at its old place: so a part of it can be counted for a selection.
 */
export function countable(text: string): string {
  return text
    .replace(PROPERTIES, spaces)
    .replace(COMMENT, spaces)
    .replace(FENCE, spaces)
    .replace(FORMULA, spaces)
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
