/**
 * Where the points stand in the text of a review. A point only knows the
 * words it is about, so a passage is kept in such a way that these words
 * lead back to it: never cut inside a word, and longer than selected when
 * the same words stand earlier in the review too.
 */
import { withoutNumber } from './numbered'

export interface Segment {
  from: number // where it begins in the text
  text: string
  points: number[] // whose passage this is part of, the shortest last
}

// Latin only: Chinese has no spaces, so a "word" there would be a sentence.
const LETTER = /[A-Za-z0-9\u00c0-\u024f]/

const isInWord = (text: string, at: number) =>
  LETTER.test(text[at - 1] ?? '') && LETTER.test(text[at] ?? '')

/** The words selected from `from` to `to`; null when there are none. */
export function passageOf(
  text: string,
  from: number,
  to: number
): string | null {
  while (from < to && /\s/.test(text[from] ?? '')) from++
  while (to > from && /\s/.test(text[to - 1] ?? '')) to--
  if (from >= to) return null
  const own = withoutNumber(text.slice(from, to))
  from = to - own.length
  while (isInWord(text, from)) from--
  while (isInWord(text, to)) to++

  while (text.indexOf(text.slice(from, to)) !== from) {
    // The word before; at a paragraph's start the one after.
    const before = /\S+[^\S\n]*$/.exec(text.slice(0, from))
    const after = /^\s*\S+/.exec(text.slice(to))
    if (before) from = before.index
    else if (after) to += after[0].length
    else break
  }
  return text.slice(from, to)
}

/** The text in pieces, each with the points it belongs to. */
export function segmentsOf(
  text: string,
  points: { id: number; quote: string | null }[]
): Segment[] {
  const next = new Map<string, number>() // the same words again: further on
  const found = points.flatMap(({ id, quote }) => {
    if (!quote) return []
    const from = text.indexOf(quote, next.get(quote) ?? 0)
    if (from === -1) return []
    next.set(quote, from + quote.length)
    return [{ id, from, to: from + quote.length }]
  })
  found.sort((a, b) => b.to - b.from - (a.to - a.from))

  const cuts = [0, text.length, ...found.flatMap(f => [f.from, f.to])]
  const edges = [...new Set(cuts)].sort((a, b) => a - b)
  return edges.slice(1).map((to, i) => {
    const from = edges[i] ?? 0
    return {
      from,
      text: text.slice(from, to),
      points: found.filter(f => f.from <= from && f.to >= to).map(f => f.id),
    }
  })
}
