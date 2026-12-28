/**
 * How well a thing matches what was typed: every word must be in it, in any
 * order, without regard to case and accents.
 */
import { plain } from '@/pages/papers/library'

/**
 * 0 is best; null when a word is in neither the name nor what is said about
 * it. `about` can be long (authors, a description): it only helps to find.
 */
export function rankOf(
  name: string,
  about: string,
  query: string
): number | null {
  const typed = plain(query).split(/\s+/).filter(Boolean)
  const inName = plain(name)
  const missing = typed.filter(word => !inName.includes(word))
  if (missing.length > 0) {
    const inAbout = plain(about)
    return missing.every(word => inAbout.includes(word)) ? 4 : null
  }
  const phrase = typed.join(' ')
  if (inName === phrase) return 0
  if (inName.startsWith(phrase)) return 1
  const nameWords = inName.split(/\s+/)
  return typed.every(word => nameWords.some(n => n.startsWith(word))) ? 2 : 3
}

export interface Ranked<T> {
  thing: T
  rank: number
}

/** The best matches first; equals keep their order. */
export function bestOf<T>(
  things: T[],
  query: string,
  textOf: (thing: T) => { name: string; about: string },
  count = Infinity
): Ranked<T>[] {
  return things
    .flatMap(thing => {
      const { name, about } = textOf(thing)
      const rank = rankOf(name, about, query)
      return rank === null ? [] : [{ thing, rank }]
    })
    .sort((a, b) => a.rank - b.rank)
    .slice(0, count)
}
