/**
 * Reads a formula as LaTeX does, as far as its numbers go: its rows, and in
 * each the `\label`, the `\tag` and whether it has a number at all.
 *
 * `count.ts` gives them their numbers. The same as `domain/notes/formulas/rows.rs`.
 */
export interface Row {
  /** Without its label, tag and `\nonumber`, and without comments. */
  tex: string
  label: string | null
  tag: string | null
  /** `\tag*`: without brackets around it. */
  isBare: boolean
  isNumbered: boolean
  /** Words over all columns, `\intertext`. */
  isWords: boolean
  /** `[2pt]` behind its `\\`. */
  gap: string
}

export interface Part {
  /** What it is drawn as: one formula, rows of `align`, or a text between. */
  kind: 'one' | 'rows' | 'words'
  /** "align" of `\begin{align*}`, "" for `$$` with nothing else. */
  name: string
  hasStar: boolean
  /** `{2}` of alignat. */
  args: string
  rows: Row[]
}

export interface Scan {
  /** LaTeX's own environment, not `$$` or `\[`. */
  isOwn: boolean
  isGroup: boolean // subequations
  /** The name of all of them, "3" of 3a and 3b. */
  label: string | null
  parts: Part[]
  /** The equations it refers to itself, as in `\text{by \eqref{eq:a}}`. */
  refs: string[]
  source: string
}

const ROWS = ['align', 'gather', 'alignat', 'flalign', 'eqnarray']
const WHOLE =
  /^\\begin\{(equation|align|gather|alignat|flalign|multline|eqnarray)(\*?)\}/
const GROUP = 'subequations'

/** What is a formula of its own, inside of another one. */
const INNER: Record<string, string> = {
  align: 'aligned',
  flalign: 'aligned',
  eqnarray: 'aligned',
  alignat: 'alignedat',
  gather: 'gathered',
  multline: 'gathered',
}
const NESTED =
  /\\(begin|end)\{(equation|align|gather|alignat|flalign|multline|eqnarray)\*?\}/g

/** KaTeX would number these by itself, and it cannot nest them. */
export const nested = (tex: string): string =>
  tex.replace(NESTED, (_, side: string, name: string) =>
    name === 'equation' ? ' ' : `\\${side}{${INNER[name] ?? name}}`
  )

const COMMAND = /[a-zA-Z]+/y
const LABEL = /\s*\{([^{}\n]*)\}/y
const NAME = /\s*\{([a-zA-Z]+\*?)\}/y
const BREAK = /\*?(\[[^\]\n]*\])?/y
const GAP = /^\[\s*-?[\d.]+\s*(?:pt|em|ex|mu|cm|mm|in|pc|bp|dd|cc|sp)\s*\]$/

/** The bracket at `at` or behind spaces: its end, or -1. */
function groupEnd(text: string, at: number): number {
  let i = at
  while (/\s/.test(text[i] ?? '')) i++
  if (text[i] !== '{') return -1
  let depth = 0
  for (; i < text.length; i++) {
    if (text[i] === '\\') i++
    else if (text[i] === '{') depth++
    else if (text[i] === '}' && --depth === 0) return i + 1
  }
  return -1
}

const emptyRow = (): Row => ({
  tex: '',
  label: null,
  tag: null,
  isBare: false,
  isNumbered: true,
  isWords: false,
  gap: '',
})

/** `hasRows`: a `\\` outside of every bracket and environment ends one. */
function readRows(text: string, hasRows: boolean, refs: string[]): Row[] {
  const rows: Row[] = []
  let row = emptyRow()
  let depth = 0
  let i = 0
  const match = (how: RegExp, at: number) => {
    how.lastIndex = at
    return how.exec(text)
  }
  while (i < text.length) {
    const c = text[i] ?? ''
    if (c === '%') {
      const end = text.indexOf('\n', i)
      i = end < 0 ? text.length : end
      continue
    }
    if (c === '{') depth++
    if (c === '}') depth = Math.max(0, depth - 1)
    if (c !== '\\') {
      row.tex += c
      i++
      continue
    }
    const name = match(COMMAND, i + 1)?.[0]
    if (name === undefined) {
      if (text[i + 1] !== '\\') {
        row.tex += text.slice(i, i + 2)
        i += 2
        continue
      }
      const found = match(BREAK, i + 2)
      i += 2 + (found?.[0].length ?? 0)
      const gap = GAP.test(found?.[1] ?? '') ? (found?.[1] ?? '') : ''
      if (!hasRows || depth > 0) {
        row.tex += `\\\\${gap}`
        continue
      }
      row.gap = gap
      rows.push(row)
      row = emptyRow()
      continue
    }
    const behind = i + 1 + name.length
    if (name === 'nonumber' || name === 'notag') {
      row.isNumbered = false
      row.tex += ' '
      i = behind
      continue
    }
    if (name === 'label') {
      const label = match(LABEL, behind)
      if (label) {
        row.label ??= label[1]?.trim() || null
        row.tex += ' '
        i = behind + label[0].length
        continue
      }
    }
    if (name === 'tag') {
      const isBare = text[behind] === '*'
      const start = behind + (isBare ? 1 : 0)
      const end = groupEnd(text, start)
      if (end > 0) {
        if (row.tag === null) {
          row.tag = text.slice(text.indexOf('{', start) + 1, end - 1).trim()
          row.isBare = isBare
        }
        row.tex += ' '
        i = end
        continue
      }
    }
    if (
      hasRows &&
      depth === 0 &&
      (name === 'intertext' || name === 'shortintertext') &&
      row.tex.trim() === ''
    ) {
      const end = groupEnd(text, behind)
      if (end > 0) {
        const words = text.slice(text.indexOf('{', behind) + 1, end - 1)
        const tex = `\\mathrlap{\\text{${words.trim()}}}`
        rows.push({ ...emptyRow(), tex, isWords: true })
        i = end
        continue
      }
    }
    if (name === 'ref' || name === 'eqref') {
      const label = match(LABEL, behind)?.[1]?.trim()
      if (label && !refs.includes(label)) refs.push(label)
    }
    if (name === 'begin' && match(NAME, behind)) depth++
    if (name === 'end' && match(NAME, behind)) depth = Math.max(0, depth - 1)
    row.tex += text.slice(i, behind)
    i = behind
  }
  rows.push(row)
  return rows
}

/** `\begin{align} … \end{align}` at the start of `text`, and its end. */
function environment(text: string, refs: string[]) {
  const begin = WHOLE.exec(text)
  if (!begin) return null
  const [all, name = '', star = ''] = begin
  const close = `\\end{${name}${star}}`
  let end = -1
  for (let i = all.length; i < text.length; i++) {
    if (text[i] === '%') {
      const line = text.indexOf('\n', i)
      if (line < 0) break
      i = line
    } else if (text[i] === '\\') {
      if (text.startsWith(close, i)) {
        end = i
        break
      }
      i++
    }
  }
  if (end < 0) return null
  let inner = text.slice(all.length, end)
  let args = ''
  if (name === 'alignat') {
    args = /^\s*\{\s*\d+\s*\}/.exec(inner)?.[0] ?? ''
    inner = inner.slice(args.length)
  }
  const hasRows = ROWS.includes(name)
  const part: Part = {
    kind: hasRows ? 'rows' : 'one',
    name,
    hasStar: star !== '',
    args: args.trim(),
    rows: readRows(inner, hasRows, refs),
  }
  return { part, end: end + close.length }
}

/** What stands in `subequations`: its formulas, and the words between. */
function readGroup(text: string, scan: Scan): void {
  let words = ''
  const say = () => {
    const [row] = readRows(words, false, scan.refs)
    words = ''
    if (!row) return
    scan.label ??= row.label
    if (row.tex.trim() === '') return
    const rest = { name: '', hasStar: true, args: '' }
    scan.parts.push({ kind: 'words', ...rest, rows: [row] })
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i] ?? ''
    if (c === '%') {
      const end = text.indexOf('\n', i)
      if (end < 0) break
      i = end - 1
      continue
    }
    if (c === '\\') {
      const found = environment(text.slice(i), scan.refs)
      if (found) {
        say()
        scan.parts.push(found.part)
        i += found.end - 1
        continue
      }
      words += text.slice(i, i + 2)
      i++
      continue
    }
    words += c
  }
  say()
}

/**
 * `isOwn`: `source` is an environment that stands in the note by itself; else
 * it is what stands between `$$`, `\[` or `$`.
 */
export function scanOf(source: string, isOwn: boolean): Scan {
  const scan: Scan = {
    isOwn,
    isGroup: false,
    label: null,
    parts: [],
    refs: [],
    source,
  }
  const text = source.trim()
  const open = `\\begin{${GROUP}}`
  const close = `\\end{${GROUP}}`
  if (text.startsWith(open) && text.endsWith(close)) {
    scan.isGroup = true
    readGroup(text.slice(open.length, -close.length), scan)
    return scan
  }
  const found = environment(text, scan.refs)
  if (found && /^\s*(?:%[^\n]*)?$/.test(text.slice(found.end)))
    scan.parts.push(found.part)
  else {
    const rows = readRows(source, false, scan.refs)
    const rest = { name: '', hasStar: false, args: '' }
    scan.parts.push({ kind: 'one', ...rest, rows })
  }
  return scan
}
