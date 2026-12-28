/** Matching brackets in a formula. Pure text in, text out. */

export const CLOSER: Record<string, string> = { '(': ')', '[': ']', '{': '}' }

/** Whether the text ends in an open \, which makes the next sign a command. */
export const escaped = (before: string) =>
  ((/\\+$/.exec(before)?.[0].length ?? 0) & 1) === 1

/** The brackets still open at the cursor, innermost last. */
function openBrackets(before: string): { sign: string; at: number }[] {
  const open: { sign: string; at: number }[] = []
  for (let at = 0; at < before.length; at++) {
    const sign = before[at] ?? ''
    if (sign === '\\') at++
    else if (sign in CLOSER) open.push({ sign, at })
    else if (sign === '}') {
      // Whatever a brace holds ends with it, closed or not.
      while (open.length > 0 && open.pop()?.sign !== '{');
    } else if (/[)\]]/.test(sign) && open.at(-1)?.sign !== '{') open.pop()
  }
  return open
}

export const innermost = (before: string) => openBrackets(before).at(-1) ?? null

/** Whether the cursor is in the braces of a script: x_{...} or x^{...}. */
export function inScript(before: string): boolean {
  const braces = openBrackets(before).filter(b => b.sign === '{')
  const last = braces.at(-1)
  return last !== undefined && /(?<!\\)[_^]\s*$/.test(before.slice(0, last.at))
}

/**
 * What to close after typing `sign`, or ''. \left takes any partner, or none
 * (\right.), so the writer closes it.
 */
export function closing(before: string, sign: string): string {
  const close = CLOSER[sign]
  if (!close || /\\left\\?$/.test(before)) return ''
  if (!escaped(before)) return close
  return sign === '{' ? '\\}' : ''
}

/**
 * How many characters around the cursor a typed closing bracket stands for,
 * when it is already there: [before, after], or null to just type it.
 */
export function overtype(
  before: string,
  after: string,
  sign: string
): [number, number] | null {
  // \} typed over \}: the \ just typed is one too many.
  if (sign === '}' && escaped(before))
    return after.startsWith('\\}') ? [1, 2] : null
  if (!/[)\]}]/.test(sign) || escaped(before)) return null
  const next = after[0] ?? ''
  if (next === sign) return [0, 1]
  // [0, 1) closes what [ opened.
  const open = innermost(before)?.sign ?? ''
  const half = /[)\]]/.test(sign) && /[)\]]/.test(next)
  return half && CLOSER[open] === next ? [0, 1] : null
}
