/**
 * Teaches the Markdown parser two things it does not know: formulas and
 * [[links]]. As nodes of the syntax tree they keep `_` and `*` inside a
 * formula from turning into italics, and "is the cursor in a formula" becomes
 * a lookup (`math/context.ts`).
 *
 * Inline `$...$` follows Pandoc: no space just inside the dollars and no digit
 * right after, so "$5 and $6" stays text. A block starts with `$$` at the
 * start of a line and ends at the next `$$` that ends a line. Like a code
 * fence, a block that is never closed runs to the end. Behind the last `$$` a
 * block can have a label, `{#eq:limit}`, see `math/numbers.ts`.
 */
import { tags } from '@lezer/highlight'
import type {
  BlockContext,
  InlineContext,
  Line,
  MarkdownConfig,
} from '@lezer/markdown'

const DOLLAR = 36
const BACKSLASH = 92
const OPEN = 91 // [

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

// ---------------------------------------------------------------------------
// Blocks

/** The end of a block: its last dollars, and the label if it has one. */
const END = /\$\$(?:[ \t]*(\{#eq:[^\s{}]+[^{}]*\}))?$/

/** `$$` alone, `$$ a`, or `$$ a $$`; not `$$a$$ and more text`. */
function startsBlock(line: Line): boolean {
  const text = line.text.slice(line.pos).trimEnd()
  if (!text.startsWith('$$')) return false
  const close = text.indexOf('$$', 2)
  return close < 0 || (close > 2 && close === END.exec(text)?.index)
}

function parseBlockMath(cx: BlockContext, line: Line): boolean {
  if (!startsBlock(line)) return false
  const from = cx.lineStart + line.pos
  const marks = [cx.elt('MathMark', from, from + 2)]
  // Less than this, and the quote or list around the block has ended.
  const base = line.basePos
  /** Where the line's last dollars are. */
  const endFrom = (start: number) => {
    const found = END.exec(line.text.trimEnd().slice(start))
    return found && { at: start + found.index, label: found[1] }
  }
  let end = endFrom(line.pos + 1)
  if (end?.at === line.pos + 1) end = null // the `$$` it starts with
  let last = cx.lineStart + line.text.length
  while (!end && cx.nextLine()) {
    if (line.basePos < base && line.text.trim() !== '') break
    end = endFrom(line.basePos)
    last = cx.lineStart + line.text.length
  }
  if (end) {
    const { at, label } = end
    const mark = cx.lineStart + at
    marks.push(cx.elt('MathMark', mark, mark + 2))
    last = cx.lineStart + line.text.trimEnd().length
    if (label) marks.push(cx.elt('EquationLabel', last - label.length, last))
    cx.nextLine()
  }
  cx.addElement(cx.elt('BlockMath', from, last, marks))
  return true
}

export const mathSyntax: MarkdownConfig = {
  defineNodes: [
    { name: 'InlineMath', style: tags.special(tags.string) },
    { name: 'BlockMath', block: true, style: tags.special(tags.string) },
    { name: 'MathMark', style: tags.processingInstruction },
    { name: 'EquationLabel' },
    { name: 'WikiLink' },
  ],
  parseInline: [
    { name: 'InlineMath', parse: parseInlineMath, before: 'Emphasis' },
    { name: 'WikiLink', parse: parseWikiLink, before: 'Link' },
  ],
  parseBlock: [
    {
      name: 'BlockMath',
      parse: parseBlockMath,
      endLeaf: (_, line) => startsBlock(line),
      before: 'FencedCode',
    },
  ],
}
