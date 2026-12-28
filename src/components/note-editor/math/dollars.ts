/**
 * Opens a formula as it is typed. A single dollar stays alone, as it may be
 * money; the closing one is added when the next character shows it is a
 * formula: $x, $\, $2x, but not "$5 a day". Pure text in, text out.
 */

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
