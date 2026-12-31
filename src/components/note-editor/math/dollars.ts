/**
 * Opens a formula as it is typed. A single dollar stays alone, as it may be
 * money; the closing one is added when the next character shows it is a
 * formula: $x, $\, $2x, but not "$5 a day". Pure text in, text out.
 */

const signs = (text: string): string[] =>
  [...text.matchAll(/(?<!\\)\$+/g)].map(([sign]) => sign)
const isOdd = (text: string): boolean => signs(text).length % 2 === 1

/**
 * Whether the dollar at the cursor is the one that was added for a formula
 * whose line has been broken since: typed again, it is stepped over. `above`
 * are the lines of the paragraph, `before` and `after` that of the cursor.
 */
export function isLeftOver(
  above: readonly string[],
  before: string,
  after: string
): boolean {
  const ahead = /^\$+/.exec(after)?.[0].length ?? 0
  const typed = /\$*$/.exec(before)?.[0].length ?? 0
  if (ahead === 0 || isOdd(after.slice(ahead))) return false
  if (isOdd(before.slice(0, before.length - typed))) return false
  const broken = above.filter(isOdd)
  const open = signs(broken.at(-1) ?? '').at(-1)
  return broken.length % 2 === 1 && open?.length === typed + ahead
}

/** The dollars to add after `typed`, given the line up to the cursor. */
export function closingDollars(before: string, typed: string): string {
  if (/[\s$]/.test(typed)) return ''
  const open = /(^|[^\\$\w])(\$\$?)(\d[\d.,]* ?)?$/.exec(before)
  if (!open) return ''
  // An odd number of dollars before means this one closes a formula.
  const earlier = before.slice(0, before.length - open[0].length)
  if (((earlier.match(/(?<!\\)\$/g) ?? []).length & 1) === 1) return ''
  const amount = open[3]
  if (amount !== undefined) {
    const formula = amount.endsWith(' ') ? /[\\;^_]/ : /[^\d.,%)\]:!?'"-]/
    if (!formula.test(typed)) return ''
  } else if (/[\d.,)\]:!?'"]/.test(typed)) return ''
  return open[2] ?? ''
}
