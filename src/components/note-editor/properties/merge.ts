/**
 * Two changes of one value: what was typed in its row, and what another program
 * wrote meanwhile. The note itself has both already; this is for the field,
 * which holds the value as it was a moment ago.
 */

/** The one stretch in which `b` is not `a`. */
function difference(a: string, b: string) {
  const least = Math.min(a.length, b.length)
  let from = 0
  while (from < least && a[from] === b[from]) from++
  let end = 0
  while (end < least - from && a.at(-1 - end) === b.at(-1 - end)) end++
  return { from, toA: a.length - end, toB: b.length - end }
}

/** What `b` has that `a` has not. */
export function added(a: string, b: string): string {
  const { from, toB } = difference(a, b)
  return b.slice(from, toB).trim()
}

/** Where a cursor at `pos` of `a` is in `b`. */
export function placeIn(pos: number, a: string, b: string): number {
  const whole = a === '' ? -1 : b.indexOf(a)
  if (whole >= 0) return whole + pos
  const { from, toA, toB } = difference(a, b)
  if (pos <= from && pos < toA) return pos
  return pos >= toA ? pos + toB - toA : toB
}

/** `base` with both changes; null when they are in the same place. */
export function merged(
  base: string,
  mine: string,
  theirs: string
): string | null {
  if (mine === base || mine === theirs) return theirs
  if (theirs === base) return mine
  // Something came before and behind it.
  if (base !== '' && theirs.includes(base))
    return theirs.replace(base, () => mine)
  const own = difference(base, mine)
  const other = difference(base, theirs)
  const text = mine.slice(own.from, own.toB)
  if (own.toA < other.from || (own.toA === other.from && own.from < own.toA))
    return theirs.slice(0, own.from) + text + theirs.slice(own.toA)
  if (own.from > other.toA || (own.from === other.toA && own.from < own.toA)) {
    const by = theirs.length - base.length
    return theirs.slice(0, own.from + by) + text + theirs.slice(own.toA + by)
  }
  return null
}
