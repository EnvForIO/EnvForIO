/**
 * Where the properties of a note are: between a first line `---` and the next
 * one. A text between two rules is none: the first line in it has to be a
 * name with a colon (`domain/notes/properties.rs` has the same rule).
 */
import type { Text } from '@codemirror/state'

export interface TopRange {
  /** The YAML, without the lines of `---`. */
  start: number
  /** Where the closing line begins and ends. */
  close: number
  to: number
}

const FIRST = /^[^\s#-].*?:(?:\s|$)/
const CLOSE = /^(?:---|\.\.\.)\s*$/
const LONGEST = 65_536 // characters; more is no list of properties

/** In the beginning of a text; `isWhole`: that is all of it. */
export function topIn(text: string): TopRange | null {
  let at = text.indexOf('\n') + 1
  if (at === 0 || text.slice(0, at).trimEnd() !== '---') return null
  const start = at
  let isKnown = false // that it has a name with a colon
  while (at <= text.length) {
    const end = text.indexOf('\n', at)
    const line = text.slice(at, end < 0 ? undefined : end)
    if (CLOSE.test(line)) return { start, close: at, to: at + line.length }
    if (!isKnown && line.trim() !== '' && !line.startsWith('#')) {
      if (!FIRST.test(line)) return null
      isKnown = true
    }
    if (end < 0) return null
    at = end + 1
  }
  return null
}

const known = new WeakMap<Text, TopRange | null>()

export function topOf(doc: Text): TopRange | null {
  const before = known.get(doc)
  if (before !== undefined) return before
  // Most notes have none, and one look says so.
  const has = doc.lines > 1 && doc.line(1).text.trimEnd() === '---'
  const top = has ? topIn(doc.sliceString(0, LONGEST)) : null
  known.set(doc, top)
  return top
}

/** The same for what a parser reads from. */
export const topOfInput = (input: {
  length: number
  read: (from: number, to: number) => string
}): TopRange | null =>
  input.read(0, Math.min(3, input.length)) === '---'
    ? topIn(input.read(0, Math.min(LONGEST, input.length)))
    : null
