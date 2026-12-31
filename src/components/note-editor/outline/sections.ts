/**
 * The sections of a note: each heading with the text up to the next one of
 * its kind. For the outline and for folding.
 *
 * Read from the lines, not from the syntax tree: that one is finished in the
 * background, so in a long note it does not know the last headings yet. A
 * line is a heading as for the parser, except in lists and quotes, whose
 * headings divide only them.
 *
 * - `# Title` as the first line, over all others, names the note and is none
 * - texts of footnotes at the end belong to the note, not to the last section
 */
import type { Text } from '@codemirror/state'
import { openerOf, signAt } from '../markdown/math-lines'
import { topOf } from '../properties/top'

export interface Section {
  /** Tells it from others, also after a change elsewhere in the note. */
  key: string
  level: number // 1 to 6
  text: string // as it reads, without the signs
  from: number // where its line begins
  head: number // and where it ends
  /** Where what is below it ends: before the next heading, or with the last
   *  line that has a text. */
  to: number
  /** Lines below the heading, 0 when there is nothing to fold. */
  lines: number
  /** Open to-dos before the next heading of any kind. */
  todos: number
}

const HEADING = /^(#{1,6})(?:[ \t]+(.*))?$/
/** For the lines of a note, where a heading or a fence can be in no other. */
export const isHeadingLine = (line: string): boolean => HEADING.test(line)

const FENCE = /^[\s>]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)*(`{3,}(?!.*`)|~{3,})/
const TODO = /^[\s>]*(?:[-*+]|\d{1,9}[.)])[ \t]+\[ \](?=[ \t]|$)/
const FOOTNOTE = /^\[\^[^\s^[\]]+\]:/
/** As in markdown/math-syntax.ts. */
const FORMULA_END = /\$\$(?:[ \t]*\{#eq:[^{}]+\})?$/

/** A heading as one reads it. Formulas keep their dollars. */
function plain(source: string): string {
  return source
    .replace(/[ \t]+#+[ \t]*$/, '')
    .replace(/!?\[\[(?:[^\]|]*\|)?([^\]|]+)\]\]/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[\^[^\]\s]+\]/g, '')
    .replace(/(\*\*|__|~~|==|`)(?=\S)(.+?)\1/g, '$2')
    .replace(/(?<![\p{L}\p{N}\\])([*_])(?=\S)(.+?)\1(?![\p{L}\p{N}])/gu, '$2')
    .replace(/\\([^\w\s])/g, '$1')
    .trim()
}

/** The same headings are read with every key. */
const texts = new Map<string, string>()
function asRead(source: string): string {
  const before = texts.get(source)
  if (before !== undefined) return before
  if (texts.size > 2000) texts.clear() // each letter typed in one is another
  const text = plain(source)
  texts.set(source, text)
  return text
}

/** What the lines are in that hide a heading: code, a formula, a comment. */
interface Hiding {
  isEnd: (line: string) => boolean
  isQuoted: boolean
}
type Inside = Hiding | null

/**
 * `\begin{align}` at the start of a line, if it has its end further down: one
 * without ends before the next heading. Nor does another kind of LaTeX hide
 * one, as in `markdown/block-math.ts`.
 */
function environmentFrom(text: string, isQuoted: boolean, below: Below) {
  const opener = openerOf(text)
  if (opener?.kind !== 'environment' || opener.before > 0 || opener.isAll)
    return null
  const isEnd = (line: string) => signAt(line, `\\end{${opener.name}}`) >= 0
  const begin = `\\begin{${opener.name}}`
  for (const line of below()) {
    const words = line.replace(/^[\s>]+/, '')
    if ((isQuoted && !/^\s*>/.test(line)) || words.startsWith(begin))
      return null
    if (isEnd(line)) return { isEnd, isQuoted }
  }
  return null
}
/** The lines after the one that is read. */
type Below = () => Iterable<string>

function insideFrom(line: string, below: Below): Inside {
  if (!/```|~~~|\$\$|<!--|\\begin\{/.test(line)) return null
  const isQuoted = /^\s*>/.test(line)
  const fence = FENCE.exec(line)?.[1]
  if (fence) {
    const until = new RegExp(`^[\\s>]*${fence[0]}{${fence.length},}\\s*$`)
    return { isEnd: line => until.test(line), isQuoted }
  }
  const text = line.replace(/^[\s>]+/, '').trimEnd()
  if (text.startsWith('$$') && !text.includes('$$', 2))
    return { isEnd: line => FORMULA_END.test(line), isQuoted }
  if (text.startsWith('<!--') && !text.includes('-->'))
    return { isEnd: line => line.includes('-->'), isQuoted }
  return text.startsWith('\\begin{')
    ? environmentFrom(text, isQuoted, below)
    : null
}

interface End {
  to: number
  number: number // of its line
}

function readSections(doc: Text): readonly Section[] {
  const found: Section[] = []
  /** The last line with a text, and the last one before footnotes. */
  let last: End = { to: 0, number: 0 }
  let own = last
  /** What is before each heading; `to` with the empty lines there. */
  const ends: End[] = []
  let inside: Inside = null
  const top = topOf(doc)
  let isFirst = true // no line with a text yet
  let titled = false
  let inFootnote = false
  let from = 0
  let number = 0
  for (const line of doc.iterLines()) {
    number++
    const to = from + line.length
    const start = from
    from = to + 1
    if (top && start < top.to) {
      if (start < top.close) continue
      last = own = { to, number }
      continue
    }
    if (line === '' || line.trim() === '') continue
    if (inside) {
      if (!inside.isQuoted || /^\s*>/.test(line)) {
        if (inside.isEnd(line.trimEnd())) inside = null
        last = { to, number }
        if (!inFootnote) own = last
        continue
      }
      inside = null // the quote has ended, and with it what was in it
    }
    const heading = line[0] === '#' ? HEADING.exec(line) : null
    if (heading) {
      ends.push(own === last ? { ...own, to: start - 1 } : own)
      titled ||= isFirst
      found.push({
        key: '',
        level: heading[1]?.length ?? 1,
        text: asRead(heading[2] ?? ''),
        from: start,
        head: to,
        to,
        lines: number, // of the heading, until the end is known
        todos: 0,
      })
      inFootnote = false
    } else {
      inFootnote =
        FOOTNOTE.test(line) || (inFootnote && /^(?: {4}|\t)/.test(line))
      const at = found.at(-1)
      if (at && line.includes('[ ]') && TODO.test(line)) at.todos++
      const next = number + 1
      inside = insideFrom(line, () =>
        next > doc.lines ? [] : doc.iterLines(next)
      )
    }
    last = { to, number }
    if (!inFootnote) own = last
    isFirst = false
  }
  ends.push(own)

  // A section ends where the next one of its level, or a higher one, begins.
  const seen = new Map<string, number>()
  found.forEach((section, i) => {
    let next = i + 1
    while ((found[next]?.level ?? 0) > section.level) next++
    const end = ends[next] ?? own
    section.lines = Math.max(0, end.number - section.lines)
    section.to = section.lines > 0 ? end.to : section.head
    const nth = (seen.get(section.text) ?? 0) + 1
    seen.set(section.text, nth)
    section.key = `${section.text}\n${nth}`
  })
  const [title, ...others] = found
  const isTitle = titled && others.every(s => s.level > (title?.level ?? 0))
  return isTitle ? others : found
}

const known = new WeakMap<Text, readonly Section[]>()

/** The headings of the note without its title, in their order. */
export function sectionsOf(doc: Text): readonly Section[] {
  const before = known.get(doc)
  if (before) return before
  const sections = readSections(doc)
  known.set(doc, sections)
  return sections
}

/** The section that `pos` is in, the innermost one; null above the first. */
export function sectionAt(doc: Text, pos: number): Section | null {
  const sections = sectionsOf(doc)
  let low = 0
  let high = sections.length
  while (low < high) {
    const middle = (low + high) >> 1
    if ((sections[middle]?.from ?? 0) <= pos) low = middle + 1
    else high = middle
  }
  return sections[low - 1] ?? null
}

export const findSection = (doc: Text, key: string): Section | null =>
  sectionsOf(doc).find(section => section.key === key) ?? null
