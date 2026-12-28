/**
 * Scripts without braces. LaTeX reads x_ij as x_i j, but whoever types it
 * means both letters, so a script takes braces when it goes on: x_ij, t_max,
 * 10^-3. Where plain LaTeX has a real use for the short form, that wins:
 * X^TX, e^xdx, x^2y, \log_2n and x_ix_j stay as typed. Anything but a letter
 * or a digit ends the script, and the cursor is never inside the braces.
 * Pure text in, text out.
 */

/** The script the cursor is right after: _i, _{ij}. */
const LAST = /(?<!\\)([_^])(?:\{([^{}\\]*)\}|([a-zA-Z0-9-]))$/

/** What may stand in braces: by itself after "_", less after "^". */
const SUB = /^(?:-?\d+|[a-zA-Z][a-zA-Z0-9]+)$/
const SUPER = /^(?:-?\d+|-[a-zA-Z])$/

export interface Edit {
  /** Characters to replace before the cursor. */
  eat: number
  insert: string
}

export const startsScript = (before: string, typed: string) =>
  /(?<!\\)[_^]$/.test(before) && /[a-zA-Z0-9-]/.test(typed)

/** The script with one more character, or null if that is not part of it. */
export function growScript(before: string, typed: string): Edit | null {
  const last = LAST.exec(before)
  if (!last) return null
  const content = (last[2] ?? last[3] ?? '') + typed
  if (!(last[1] === '_' ? SUB : SUPER).test(content)) return null
  return { eat: last[0].length - 1, insert: `{${content}}` }
}

/**
 * Takes the braces away again when a second script of the same kind follows:
 * x_{ix}_ cannot be, so x_ix_j was two terms.
 */
export function shrinkScript(before: string, typed: string): Edit | null {
  const last = LAST.exec(before)
  if (last?.[2] === undefined || !/[_^]/.test(typed)) return null
  const base = before.slice(0, last.index)
  const other = /(?<!\\)([_^])(?:\{[^{}]*\}|[^{}\s\\]|\\[a-zA-Z]+)$/.exec(base)
  if (typed !== last[1] && typed !== other?.[1]) return null
  return { eat: last[0].length - 1, insert: last[2] }
}
