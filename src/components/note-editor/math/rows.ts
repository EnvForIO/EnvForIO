/**
 * Enter inside a matrix, `cases` or `aligned`: starts the next row with the
 * same columns, and on an empty last row leaves the block, as Enter does in a
 * list. Whoever types \\ or \end themselves gets a plain line break. Pure
 * text in, text out.
 */

export interface RowBreak {
  /** Characters to replace before and after the cursor. */
  before: number
  after: number
  /** With □ for every empty place. */
  insert: string
}

const ENVIRONMENT = /\\(begin|end)\{([a-zA-Z*]+)\}/g

/** Start of the innermost open environment's content, or -1. */
function openEnvironment(before: string): number {
  const open: number[] = []
  for (const m of before.matchAll(ENVIRONMENT)) {
    if (m[1] === 'begin') open.push(m.index + m[0].length)
    else open.pop()
  }
  return open.at(-1) ?? -1
}

export function rowBreak(
  before: string,
  after: string,
  block: boolean
): RowBreak | null {
  const start = openEnvironment(before)
  if (start < 0) return null
  // No \end yet: it is being written by hand.
  if (/\\(?:begin|end)\{/.exec(after)?.[0] !== '\\end{') return null
  const content = before.slice(start)
  const row = content.slice(content.lastIndexOf('\\\\') + 1).replace(/^\\/, '')
  const rest = /^[^\\\n]*/.exec(after)?.[0] ?? ''

  const blank = /^[\s>&=]*$/ // also the signs of a quote
  const end = /^[\s>&=]*\\end\{[a-zA-Z*]+\}/.exec(after)?.[0]
  const byHand =
    /\\\\(?:\[[^\]]*\])?[ \t]*$/.test(before) && !rest.includes('&')
  if (byHand || (row + rest).trim() === '') return null
  if (end && content.includes('\\\\') && blank.test(row)) {
    const tail = /\s*\\\\[\s>&=]*$/.exec(before)?.[0] ?? ''
    const close = end.slice(end.indexOf('\\end'))
    const gap = block && tail.includes('\n') ? '\n' : ' '
    return { before: tail.length, after: end.length, insert: `${gap}${close}□` }
  }

  // The new row lines up the way this one does: "&" or "&=".
  const separators = (row + rest).match(/(?<!\\)&=?/g) ?? []
  const cells = ['□', ...separators.map(s => `${s} □`)].join(' ')
  const tail = /[ \t]*$/.exec(before)?.[0].length ?? 0
  return {
    before: tail,
    after: 0,
    insert: ` \\\\${block ? '\n' : ' '}${cells}`,
  }
}
