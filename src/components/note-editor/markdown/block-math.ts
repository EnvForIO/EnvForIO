/**
 * The part of the Markdown parser that reads formulas on lines of their own.
 *
 * Whether `\begin{align}` begins one depends on lines further down: with no
 * `\end{align}` it must not take the rest of the note along. So it looks ahead
 * and goes back. The parser can keep what it read before a change, and what is
 * below may have changed since: `fresh` lets go of a formula that was open and
 * may not be any more.
 */
import {
  BlockContext,
  type Element,
  type LeafBlock,
  type LeafBlockParser,
  type Line,
} from '@lezer/markdown'
import {
  IterMode,
  type Input,
  type ParseWrapper,
  TreeFragment,
} from '@lezer/common'
import { definitionsEnd } from '../math/macros'
import { readingOf } from './is-formula'
import {
  beginsAgain,
  closerIn,
  DOLLARS,
  isBlank,
  beginsOther,
  MOST_LINES,
  openerOf,
  type Opener,
} from './math-lines'

const LABEL = /\\label\s*\{[^{}\n]*\}/g
const CODE = 4 // spaces

const textOf = (line: Line) => line.text.slice(line.pos)
const isEmpty = (line: Line) => line.text.trim() === '' || line.next < 0

// ---------------------------------------------------------------------------
// Ahead and back

/** What the parser moves on with; it does not say so in its types. */
interface Inside {
  lineStart: number
  absoluteLineStart: number
  absoluteLineEnd: number
  rangeI: number
  atEnd: boolean
}
const inside = (cx: BlockContext) => cx as unknown as Inside
/** How many of the quotes and lists around it the line is in. */
const depthOf = (line: Line) => (line as unknown as { depth: number }).depth

/** Goes through the lines below, until `see` says so, and comes back. */
function lookAhead(
  cx: BlockContext,
  line: Line,
  see: (line: Line) => boolean
): void {
  const { lineStart, absoluteLineStart, absoluteLineEnd, rangeI, atEnd } =
    inside(cx)
  const was = { ...line, markers: [...line.markers] }
  while (cx.nextLine() && see(line));
  Object.assign(line, was)
  Object.assign(cx, {
    lineStart,
    absoluteLineStart,
    absoluteLineEnd,
    rangeI,
    atEnd,
  })
}

type Found = Opener & { isClosed: boolean }

/**
 * The formula that begins in this line, if the lines below agree. `depth`: how
 * many quotes and lists it is in. A line below a paragraph can be in fewer.
 */
function formulaIn(cx: BlockContext, line: Line, depth: number): Found | null {
  const opener = openerOf(textOf(line))
  if (!opener) return null
  const { kind, before, size } = opener
  if (line.indent >= line.baseIndent + CODE && (kind === 'dollars' || before))
    return null
  if (kind === 'dollars' || kind === 'definitions' || opener.isAll)
    return { ...opener, isClosed: true }
  let tex = textOf(line).slice(before + size)
  let isClosed = false
  lookAhead(cx, line, line => {
    // Behind words it is a part of their paragraph, and LaTeX allows no empty
    // line in `\[ \]`.
    const endsAtBlank = kind === 'brackets' || before > 0
    if (isEmpty(line)) return !endsAtBlank
    if (depthOf(line) < depth) return false
    const text = textOf(line)
    if (beginsAgain(opener, text) || (endsAtBlank && beginsOther(text)))
      return false
    const close = closerIn(opener, line.text.slice(line.basePos))
    const rest = line.text.slice(line.basePos)
    tex += `\n${close ? rest.slice(0, close.at) : rest}`
    isClosed = close !== null
    return !isClosed
  })
  if (kind === 'brackets')
    return isClosed && readingOf(tex, 'lines') === 'formula'
      ? { ...opener, isClosed }
      : null
  return isClosed || before === 0 ? { ...opener, isClosed } : null
}

// ---------------------------------------------------------------------------

function parse(cx: BlockContext, line: Line): boolean {
  const { depth } = cx
  const opener = formulaIn(cx, line, depth)
  if (!opener) return false
  const { size, isClosed, before } = opener
  const from = cx.lineStart + line.pos + before
  if (before > 0) {
    const words = textOf(line).slice(0, before).trimEnd()
    const at = cx.lineStart + line.pos
    const inline = cx.parser.parseInline(words, at)
    cx.addElement(cx.elt('Paragraph', at, at + words.length, inline))
  }
  const marks: Element[] = []
  if (size > 0) marks.push(cx.elt('MathMark', from, from + size))
  // For definitions, all lines so far: one can go on in the next line.
  let known = ''
  let count = 1

  /** Where the formula ends, looked for in the line from `start` on. */
  const endIn = (start: number) => {
    const text = line.text.trimEnd().slice(start)
    if (opener.kind === 'dollars') {
      const found = DOLLARS.exec(text)
      const label = found?.[1]
      return found && { at: found.index, size: 2, label, behind: text.length }
    }
    if (opener.kind === 'definitions') {
      const before = known === '' ? 0 : known.length + 1
      known += (known === '' ? '' : '\n') + text
      const end = definitionsEnd(known)
      if (end < 0) return null
      const at = Math.max(0, end - before)
      return { at, size: 0, label: undefined, behind: at }
    }
    const found = closerIn(opener, text)
    return (
      found && { ...found, label: undefined, behind: found.at + found.size }
    )
  }
  const addLabels = (start: number, end: number) => {
    if (opener.kind === 'definitions') return
    for (const { 0: label, index } of line.text
      .slice(start, end)
      .matchAll(LABEL)) {
      const at = cx.lineStart + start + index
      marks.push(cx.elt('EquationLabel', at, at + label.length))
    }
  }

  let start = line.pos + before + (opener.kind === 'dollars' ? 1 : size)
  let end = endIn(start)
  // The `$$` it starts with.
  if (end && opener.kind === 'dollars' && end.at === 0) end = null
  let last = cx.lineStart + line.text.length
  while (!end) {
    addLabels(start, line.text.length)
    if (!cx.nextLine()) break
    // The quote or list around it has ended.
    const isBlankLine = isEmpty(line)
    if (!isBlankLine && depthOf(line) < depth) break
    if (isBlankLine && opener.kind === 'definitions') break
    if (opener.kind === 'definitions' && ++count > MOST_LINES) break
    if (!isClosed) {
      if (isBlankLine || beginsOther(textOf(line))) break
      if (beginsAgain(opener, textOf(line))) break
    }
    start = line.basePos
    end = isBlankLine ? null : endIn(start)
    last = cx.lineStart + line.text.length
  }
  let rest: Element | null = null
  if (end) {
    const at = start + end.at
    addLabels(start, at)
    const mark = cx.lineStart + at
    if (end.size > 0) marks.push(cx.elt('MathMark', mark, mark + end.size))
    const text = line.text.trimEnd()
    const behind = start + end.behind
    last = cx.lineStart + text.length
    if (end.label)
      marks.push(cx.elt('EquationLabel', last - end.label.length, last))
    // "\end{align} where x is …": a formula, and a text behind it.
    const words = text.slice(behind)
    if (!isBlank(words)) {
      last = cx.lineStart + behind
      const at = last + words.length - words.trimStart().length
      const inline = cx.parser.parseInline(words.trimStart(), at)
      rest = cx.elt('Paragraph', at, cx.lineStart + text.length, inline)
    }
    cx.nextLine()
  }
  const isDefining = opener.kind === 'definitions'
  const name = isDefining
    ? 'MathDefinitions'
    : isClosed
      ? 'BlockMath'
      : 'OpenMath'
  cx.addElement(cx.elt(name, from, last, marks))
  if (rest) cx.addElement(rest)
  return true
}

/**
 * Right below a text a line indented by four spaces belongs to it. A formula
 * there begins a block all the same.
 */
class Indented implements LeafBlockParser {
  nextLine(cx: BlockContext, line: Line, leaf: LeafBlock): boolean {
    if (line.indent < line.baseIndent + CODE) return false
    if (/\n[\s|:-]*-[\s|:-]*(?:\n|$)/.test(leaf.content)) return false // a table
    if (!formulaIn(cx, line, depthOf(line))) return false
    const { start, content } = leaf
    const inline = cx.parser.parseInline(content, start)
    const end = start + content.length
    cx.addLeafElement(leaf, cx.elt('Paragraph', start, end, inline))
    parse(cx, line)
    return true
  }

  finish(): boolean {
    return false
  }
}

export const blockMath = {
  name: 'BlockMath',
  parse,
  leaf: () => new Indented(),
  endLeaf: (cx: BlockContext, line: Line) =>
    formulaIn(cx, line, depthOf(line)) !== null,
  before: 'IndentedCode',
}

// ---------------------------------------------------------------------------
// What was open may be closed by now

/** Blocks that can have formulas in them. */
const AROUND =
  /^(?:Document|Blockquote|(?:Bullet|Ordered)List|ListItem|Footnote)$/

/** Where the first formula of `fragment` is that may have been closed. */
function staleFrom(fragment: TreeFragment, input: Input): number | null {
  const { tree, from, to, offset } = fragment
  let stale: number | null = null
  tree.iterate({
    from: from + offset,
    to: to + offset,
    mode: IterMode.IgnoreMounts,
    enter: node => {
      if (stale !== null) return false
      if (node.name !== 'OpenMath') return AROUND.test(node.name)
      const at = node.from - offset
      if (at < from || at >= input.length) return false
      const below = input.read(at, input.length)
      const name = /^\\begin\{([a-z]+\*?)\}/.exec(below)?.[1] ?? ''
      const end = below.indexOf(`\\end{${name}}`)
      const next = below.indexOf(`\\begin{${name}}`, 1)
      if (end > 0 && (next < 0 || end < next)) stale = at
      return false
    },
  })
  return stale
}

export const fresh: ParseWrapper = (inner, input, fragments) => {
  const kept: TreeFragment[] = []
  let isStale = false
  for (const fragment of fragments) {
    const at = staleFrom(fragment, input)
    if (at === null) {
      kept.push(fragment)
      continue
    }
    isStale = true
    const { from, tree, offset } = fragment
    if (at > from) kept.push(new TreeFragment(from, at, tree, offset))
    break // and all that is below it
  }
  if (!isStale) return inner
  // With code of other languages in it the parser has another one around it.
  const base = (inner as { baseParse?: unknown }).baseParse ?? inner
  if (!(base instanceof BlockContext)) return inner
  const own = base as unknown as { fragments: object | null }
  const Cursor = own.fragments?.constructor as
    | (new (fragments: readonly TreeFragment[], input: Input) => object)
    | undefined
  if (Cursor) own.fragments = kept.length > 0 ? new Cursor(kept, input) : null
  return inner
}
