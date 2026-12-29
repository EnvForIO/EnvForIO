/** Scores as they are typed and shown. */

/** null: nothing typed; undefined: not a number. "3,5" is one too. */
export function readNumber(
  typed: string,
  isCount = false
): number | null | undefined {
  const text = typed.trim().replace(',', '.')
  if (text === '') return null
  if (!(isCount ? /^\d{1,3}$/ : /^-?\d{1,4}(\.\d{1,3})?$/).test(text))
    return undefined
  return Number(text)
}

/** An average: "6.3", "4.0". */
export const oneDecimal = (n: number): string => n.toFixed(1)

/** Above the highest there is. Without one anything goes. */
export const isAbove = (n: number | null, max: number | null): boolean =>
  n !== null && max !== null && n > max

export const NONE = '–' // not known yet
