/**
 * Which heading of a note became which, when several change at once or one
 * after another: links go by the words of a heading, so whoever updates them
 * has to know what each was called before.
 */
import type { Heading, HeadingChange } from '@/lib/tauri-bindings'

/** For each heading of before, its place now; null when it is gone. */
export type Pairs = (number | null)[]

const MOST_CELLS = 1_000_000 // of the table below

const isSame = (a: Heading | undefined, b: Heading | undefined) =>
  !!a && !!b && a.level === b.level && a.words === b.words

/** By their order only: those that are the same, and as many others between
 *  them, if their levels are the same as well. */
export function pairUp(a: readonly Heading[], b: readonly Heading[]): Pairs {
  const width = b.length + 1
  const isSmall = (a.length + 1) * width <= MOST_CELLS
  const longest = new Uint32Array(isSmall ? (a.length + 1) * width : 0)
  const at = (i: number, j: number) => longest[i * width + j] ?? 0
  if (isSmall)
    for (let i = a.length - 1; i >= 0; i--)
      for (let j = b.length - 1; j >= 0; j--)
        longest[i * width + j] = isSame(a[i], b[j])
          ? at(i + 1, j + 1) + 1
          : Math.max(at(i + 1, j), at(i, j + 1))

  const pairs: Pairs = a.map(() => null)
  const between = (i0: number, i1: number, j0: number, j1: number) => {
    const isLike =
      i1 - i0 === j1 - j0 &&
      a.slice(i0, i1).every(({ level }, n) => level === b[j0 + n]?.level)
    if (isLike) for (let i = i0; i < i1; i++) pairs[i] = j0 + i - i0
  }
  let [i, j, i0, j0] = [0, 0, 0, 0]
  while (i < a.length && j < b.length) {
    if (isSame(a[i], b[j])) {
      between(i0, i, j0, j)
      pairs[i] = j
      i0 = ++i
      j0 = ++j
    } else if (at(i + 1, j) >= at(i, j + 1)) i++
    else j++
  }
  between(i0, a.length, j0, b.length)
  return pairs
}

/** Both as one change. Another program can have changed the note between. */
export function together(
  first: HeadingChange,
  second: HeadingChange
): HeadingChange {
  const isNext =
    first.after.length === second.before.length &&
    first.after.every((heading, i) => isSame(heading, second.before[i]))
  const between = isNext ? null : pairUp(first.after, second.before)
  const now = first.now.map(was => {
    const next = was === null || !between ? was : (between[was] ?? null)
    return next === null ? null : (second.now[next] ?? null)
  })
  return { before: first.before, after: second.after, now }
}

/** Whether a heading that is still there has other words. */
export const hasOtherWords = ({ before, after, now }: HeadingChange): boolean =>
  before.some(({ words }, i) => {
    const is = now[i] ?? null
    return is !== null && after[is]?.words !== words
  })
