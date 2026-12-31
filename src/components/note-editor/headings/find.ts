/**
 * The headings of a note, and which one a link means: `[[Note#Heading]]`, or
 * `[[Note#Method#Loss]]` for the Loss below Method. Signs count for nothing
 * when a heading is looked for, as a link cannot hold all of them; one that
 * is the same to the letter goes first.
 *
 * The same rules as `domain/notes/headings.rs`; both are tested with
 * `heading_cases.json`.
 */
import type { EditorState } from '@codemirror/state'
import type { Tree } from '@lezer/common'
import type { Heading } from '@/lib/tauri-bindings'
import { wholeTree } from '../markdown/reading'

export interface HeadingAt extends Heading {
  /** From the first `#` to the end of the line. */
  from: number
  to: number
}

export const PATIENCE = 500 // ms, for a long note that is not read to its end yet

/** "Method" of `## Method ##`. */
function wordsOf(line: string): string {
  const words = line.replace(/^#+/, '').trim()
  const open = words.replace(/#+$/, '')
  return open === '' || /[ \t]$/.test(open) ? open.trimEnd() : words
}

/** Where the properties end that some editors keep between `---` at the top. */
function endOfProperties(text: string): number {
  return (
    /^---[ \t]*\n(?:[^\n]*\n)*?---[ \t]*(?:\n|$)/.exec(text)?.[0].length ?? 0
  )
}

export function headingsIn(text: string, tree: Tree): HeadingAt[] {
  const start = endOfProperties(text)
  const found: HeadingAt[] = []
  tree.iterate({
    enter: ({ name, from, to }) => {
      const level = /^ATXHeading([1-6])$/.exec(name)?.[1]
      if (level === undefined)
        return !/^(?:Paragraph|Table|FencedCode|BlockMath)$/.test(name)
      const words = wordsOf(text.slice(from, to))
      if (words !== '' && from >= start)
        found.push({ level: Number(level), words, from, to })
      return false
    },
  })
  return found
}

/** Not for every key: it reads the whole note. None when there was no time for
 *  all of them: a link could be meant for another one. */
export function headingsOf(state: EditorState): HeadingAt[] {
  const tree = wholeTree(state, PATIENCE)
  return tree ? headingsIn(state.doc.toString(), tree) : []
}

// ---------------------------------------------------------------------------
// Which one is meant

const SIGNS = /[!"#$%&()*+,.:;<=>?@^`{|}~/[\]\\]/g // Obsidian's

const folded = (words: string) => words.toLowerCase().normalize('NFC')

const keyOf = (words: string) =>
  folded(words).replace(SIGNS, ' ').split(/\s+/).filter(Boolean).join(' ')

/** A heading as one reads it. Formulas keep their dollars. */
function readsAs(words: string): string {
  return words
    .replace(/!?\[\[(?:[^\]|]*\|)?([^\]|]+)\]\]/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[\^[^\]\s]+\]/g, '')
    .replace(/(\*\*|__|~~|==|`)(?=\S)(.+?)\1/g, '$2')
    .replace(/(?<![\p{L}\p{N}\\])([*_])(?=\S)(.+?)\1(?![\p{L}\p{N}])/gu, '$2')
    .replace(
      /\$[^$]+\$|\\([!-/:-@[-`{-~])/g,
      (all, sign?: string) => sign ?? all
    )
    .trim()
}

/** Whether a link that says `name`, from `keyOf`, can mean it. */
const isCalled = ({ words }: Heading, name: string) =>
  name !== '' && (keyOf(words) === name || keyOf(readsAs(words)) === name)

/** How GitHub writes a heading in an address: "the-loss". */
const slugOf = (words: string) =>
  words
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N} \-_]/gu, '')
    .replaceAll(' ', '-')

/** The headings the one at `index` is below, the highest first. */
function above(all: readonly Heading[], index: number): Heading[] {
  const over: Heading[] = []
  let level = all[index]?.level ?? 0
  for (const heading of all.slice(0, index).reverse()) {
    if (heading.level >= level) continue
    level = heading.level
    over.unshift(heading)
  }
  return over
}

/** Its place in `all`, or -1. */
export function findHeading(all: readonly Heading[], written: string): number {
  const exact = folded(written.trim())
  if (exact === '') return -1
  const toTheLetter = all.findIndex(
    ({ words }) => folded(words) === exact || folded(readsAs(words)) === exact
  )
  if (toTheLetter >= 0) return toTheLetter

  const keys = written
    .split('#')
    .filter(part => part.trim() !== '')
    .map(keyOf)
  const last = keys.pop() ?? ''
  const hasLast = (heading: Heading) => isCalled(heading, last)
  if (keys.length > 0) {
    const byWay = all.findIndex((heading, index) => {
      if (!hasLast(heading)) return false
      let named = 0
      for (const over of above(all, index))
        if (isCalled(over, keys[named] ?? '')) named++
      return named === keys.length
    })
    if (byWay >= 0) return byWay
  }
  const key = keyOf(written)
  const same = all.findIndex(heading => isCalled(heading, key))
  if (same >= 0) return same
  const slug = written.trim().toLowerCase()
  const address = all.findIndex(({ words }) => slugOf(words) === slug)
  if (address >= 0 || keys.length === 0) return address
  // One above it has another name by now: still the one meant, if no other
  // has its words.
  const ones = all.filter(hasLast)
  return ones.length === 1 && ones[0] ? all.indexOf(ones[0]) : -1
}

// ---------------------------------------------------------------------------
// Writing a link

/** Its words without what would end a link or begin another part of it. */
function linkable(words: string): string {
  // One dollar or backtick could open a formula or code with another behind
  // the link.
  const isOdd = (sign: string) => words.split(sign).length % 2 === 0
  let written = readsAs(words).replace(/[[\]|#^\\]/g, ' ')
  if (isOdd('$')) written = written.replaceAll('$', ' ')
  if (isOdd('`')) written = written.replaceAll('`', ' ')
  return written.split(/\s+/).filter(Boolean).join(' ')
}

/** What to write behind the `#` for the heading at `index`, with those above
 *  it where that takes them; null when nothing leads there. */
export function linkToHeading(
  all: readonly Heading[],
  index: number
): string | null {
  const heading = all[index]
  if (!heading) return null
  let written = linkable(heading.words)
  const over = above(all, index)
  while (written !== '') {
    if (findHeading(all, written) === index) return written
    const next = over.pop()
    if (!next) return null
    written = [linkable(next.words), written].filter(Boolean).join('#')
  }
  return null
}
