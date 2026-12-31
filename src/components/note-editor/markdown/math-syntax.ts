/**
 * Teaches the Markdown parser two things it does not know: formulas and
 * [[links]]. As nodes of the syntax tree they keep `_` and `*` inside a
 * formula from turning into italics, and "is the cursor in a formula" becomes
 * a lookup (`math/context.ts`).
 *
 * Inline `$...$` follows Pandoc: no space just inside the dollars and no digit
 * right after, so "$5 and $6" stays text; `\(...\)` is the same. A block
 * starts with `$$` at the start of a line and ends at the next `$$` that ends a
 * line. LaTeX as in a paper is one as well, `\begin{align}` to its `\end`: see
 * `math-lines.ts` and `block-math.ts`. Like a code fence, a `$$` that is never
 * closed runs to the end; a `\begin` only to the next empty line. Behind the
 * last `$$` a block can have a label, `{#eq:limit}`, see
 * `math/numbers.ts`.
 *
 * Indented by four spaces a line is code for Markdown. A paper's source often
 * is, so what begins with `\begin{align}` is a formula there, too.
 */
import { tags } from '@lezer/highlight'
import type { InlineContext, MarkdownConfig } from '@lezer/markdown'
import { blockMath, fresh } from './block-math'
import { bracketsAt } from './is-formula'

const DOLLAR = 36
const BACKSLASH = 92
const OPEN = 91 // [
const ROUND = 40 // (

const isSpace = (code: number) => code === 32 || code === 9 || code === 10
const isDigit = (code: number) => code >= 48 && code <= 57

/**
 * Where the closing dollars start, or -1. A formula stays on one line.
 * `\$` is a sign and closes nothing, unless nothing else does: that is
 * `$a\$` while someone is about to type a command. In the same way `$a + $` is
 * a formula in the making, but not "$5 or $x$".
 */
function closingDollar(cx: InlineContext, start: number, size: number): number {
  let escaped = -1
  for (let pos = start; pos < cx.end; pos++) {
    const code = cx.char(pos)
    if (code === 10) break
    if (code === BACKSLASH) {
      pos++
      if (cx.char(pos) === 10) break // the line ends with it
      if (cx.char(pos) === DOLLAR && !isDigit(cx.char(pos + 1))) escaped = pos
    } else if (code === DOLLAR) {
      if (size === 2) return cx.char(pos + 1) === DOLLAR ? pos : -1
      const next = cx.char(pos + 1)
      const closes = isSpace(cx.char(pos - 1))
        ? next < 0 ||
          isSpace(next) ||
          /[.,;:!?)]/.test(cx.slice(pos + 1, pos + 2))
        : !isDigit(next)
      return closes ? pos : -1
    }
  }
  return size === 1 ? escaped : -1
}

function parseInlineMath(cx: InlineContext, next: number, pos: number): number {
  if (next !== DOLLAR) return -1
  const size = cx.char(pos + 1) === DOLLAR ? 2 : 1
  const start = pos + size
  if (size === 1 && isSpace(cx.char(start))) return -1
  const close = closingDollar(cx, start, size)
  if (close <= start) return -1
  return cx.addElement(
    cx.elt('InlineMath', pos, close + size, [
      cx.elt('MathMark', pos, start),
      cx.elt('MathMark', close, close + size),
    ])
  )
}

/**
 * `\(a\)`, and `\[ a = b \]` within a line. One with a command that only the
 * note can know is a `MaybeMath`: a text as well, until it is drawn.
 */
function parseTexMath(cx: InlineContext, next: number, pos: number): number {
  if (next !== BACKSLASH) return -1
  const open = cx.char(pos + 1)
  if (open !== ROUND && open !== OPEN) return -1
  const start = Math.max(cx.offset, pos - 2)
  const found = bracketsAt(cx.slice(start, cx.end), pos - start)
  if (!found || found.reading === 'text') return -1
  const end = pos + found.length
  if (found.reading === 'maybe') {
    const inner = cx.parser.parseInline(cx.slice(pos + 2, end - 2), pos + 2)
    return cx.addElement(
      cx.elt('MaybeMath', pos, end, [
        cx.elt('Escape', pos, pos + 2),
        ...inner,
        cx.elt('Escape', end - 2, end),
      ])
    )
  }
  const mark = open === OPEN ? 'MathMark' : 'TexMark'
  return cx.addElement(
    cx.elt('InlineMath', pos, end, [
      cx.elt(mark, pos, pos + 2),
      cx.elt(mark, end - 2, end),
    ])
  )
}

function parseWikiLink(cx: InlineContext, next: number, pos: number): number {
  if (next !== OPEN || cx.char(pos + 1) !== OPEN) return -1
  const end = /^\[\[[^[\]\n]+\]\]/.exec(cx.slice(pos, cx.end))?.[0].length
  if (!end) return -1
  return cx.addElement(
    cx.elt('WikiLink', pos, pos + end, [
      cx.elt('LinkMark', pos, pos + 2),
      cx.elt('LinkMark', pos + end - 2, pos + end),
    ])
  )
}

export const mathSyntax: MarkdownConfig = {
  defineNodes: [
    { name: 'InlineMath', style: tags.special(tags.string) },
    { name: 'MaybeMath' },
    { name: 'BlockMath', block: true, style: tags.special(tags.string) },
    // A `\begin{align}` without its `\end`.
    { name: 'OpenMath', block: true, style: tags.special(tags.string) },
    {
      name: 'MathDefinitions',
      block: true,
      style: tags.special(tags.string),
    },
    { name: 'MathMark', style: tags.processingInstruction },
    { name: 'TexMark', style: tags.processingInstruction },
    { name: 'EquationLabel' },
    { name: 'WikiLink' },
  ],
  parseInline: [
    { name: 'TexMath', parse: parseTexMath, before: 'Escape' },
    { name: 'InlineMath', parse: parseInlineMath, before: 'Emphasis' },
    { name: 'WikiLink', parse: parseWikiLink, before: 'Link' },
  ],
  parseBlock: [blockMath],
  wrap: fresh,
}
