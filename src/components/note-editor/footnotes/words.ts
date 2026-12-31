/**
 * What a footnote says, apart from how it stands in the note: there its
 * further lines are indented, in a quote with a mark before that. Pure.
 */
import { ChangeSet, type EditorState, Text } from '@codemirror/state'
import type { Footnote } from './find'

const INDENT = 4 // spaces, see syntax.ts

export interface Splice {
  from: number
  to: number
  insert: string
}

/** What differs between two texts, as one change; null if nothing does. */
export function spliceOf(a: string, b: string): Splice | null {
  if (a === b) return null
  let same = 0
  while (same < a.length && same < b.length && a[same] === b[same]) same++
  let end = 0
  const most = Math.min(a.length, b.length) - same
  while (end < most && a[a.length - 1 - end] === b[b.length - 1 - end]) end++
  return {
    from: same,
    to: a.length - end,
    insert: b.slice(same, b.length - end),
  }
}

/** Both changes to `base`: words typed on either side are never lost. */
export function merged(base: string, mine: string, theirs: string): string {
  if (mine === theirs || theirs === base) return mine
  const own = spliceOf(base, mine)
  const other = spliceOf(base, theirs)
  if (!own || !other) return theirs
  const first = ChangeSet.of(other, base.length)
  const then = ChangeSet.of(own, base.length).map(first)
  return then.apply(Text.of(theirs.split('\n'))).toString()
}

/** Typed words as a footnote can hold them. */
export const plain = (typed: string): string =>
  typed
    .split('\n')
    .map(line => (line.trim() === '' ? '' : line))
    .join('\n')
    .replace(/^[ \t]+/, '')
    .trimEnd()

// ---------------------------------------------------------------------------

/** What stands before a further line of this footnote. */
function margin(state: EditorState, { from }: Pick<Footnote, 'from'>) {
  const line = state.doc.lineAt(from)
  const before = line.text.slice(0, from - line.from)
  const quotes = before.match(/>/g)?.length ?? 0
  const quote = /^(?:[ \t]*>[ \t]?)*/.exec(before)?.[0] ?? ''
  const indent = before.length - quote.length + INDENT
  return {
    /** Of a line with words, and of an empty one. */
    words: quote + ' '.repeat(indent),
    empty: quote.trimEnd(),
    sign: new RegExp(
      `^(?:[ \\t]*>[ \\t]?){0,${quotes}}(?: {1,${indent}}|\\t)?`
    ),
  }
}

type Place = Pick<Footnote, 'from' | 'start' | 'to'>

export function readWords(state: EditorState, place: Place): string {
  const { sign } = margin(state, place)
  const [first = '', ...rest] = state
    .sliceDoc(place.start, place.to)
    .split('\n')
  return plain([first, ...rest.map(l => l.replace(sign, ''))].join('\n'))
}

/**
 * The change to the note that makes the footnote say `words`. Lines that say
 * the same as before keep the indent they have, whoever wrote it.
 */
export function changeWords(
  state: EditorState,
  place: Place,
  words: string
): Splice | null {
  const { words: before, empty, sign } = margin(state, place)
  const old = state.sliceDoc(place.start, place.to)
  const lines = old.split('\n')
  const said = lines.map((line, i) => (i === 0 ? line : line.replace(sign, '')))
  const next = words.split('\n')
  let top = 0
  while (top < next.length && top < said.length && next[top] === said[top])
    top++
  let end = 0
  const most = Math.min(next.length, said.length) - top
  while (end < most && next.at(-1 - end) === said.at(-1 - end)) end++
  const now = next.map((line, i) => {
    if (i < top) return lines[i]
    if (i >= next.length - end) return lines[lines.length - next.length + i]
    if (i === 0) return line
    return line === '' ? empty : before + line
  })
  const change = spliceOf(old, now.join('\n'))
  if (!change) return null
  // "[^1]:" gets a space before its first word.
  const isClose = state.sliceDoc(place.start - 1, place.start) === ':'
  if (isClose && change.from === 0 && !/^\s/.test(change.insert))
    change.insert = ` ${change.insert}`
  return {
    ...change,
    from: place.start + change.from,
    to: place.start + change.to,
  }
}
