/**
 * Teaches the Markdown parser footnotes as Pandoc and GitHub write them:
 * `[^1]` or `[^name]` in the text, `[^1]: ...` for what it says, with more
 * paragraphs indented by four spaces, and Pandoc's `^[said on the spot]`.
 *
 * Code and formulas are read before these, so `[^a-z]` in a regular
 * expression and `x^2` stay as they are.
 */
import type {
  BlockContext,
  InlineContext,
  Line,
  MarkdownConfig,
} from '@lezer/markdown'

const OPEN = 91 // [
const CLOSE = 93 // ]
const HAT = 94 // ^
const BACKSLASH = 92
const BACKTICK = 96

/** The label may hold all but spaces, brackets and ^, as for Pandoc. */
const MARK = /^\[\^[^\s^[\]]+\]/
const TEXT = /^\[\^[^\s^[\]]+\]:/
const LONGEST_LABEL = 200 // characters
const LONGEST_INLINE = 5000 // characters, so that a stray "^[" costs little
const INDENT = 4 // spaces before a further paragraph

function parseMark(cx: InlineContext, next: number, pos: number): number {
  if (next !== OPEN || cx.char(pos + 1) !== HAT) return -1
  const rest = cx.slice(pos, Math.min(cx.end, pos + LONGEST_LABEL))
  const length = MARK.exec(rest)?.[0].length
  // "[^1](address)" is a link, for GitHub as well.
  if (!length || /^\([^\s()]+\)/.test(rest.slice(length))) return -1
  const end = pos + length
  return cx.addElement(
    cx.elt('FootnoteRef', pos, end, [
      cx.elt('FootnoteSign', pos, pos + 2),
      cx.elt('FootnoteSign', end - 1, end),
    ])
  )
}

// ---------------------------------------------------------------------------
// ^[said on the spot]

/** Where the bracket opened before `start` closes, or -1. */
function closingBracket(cx: InlineContext, start: number): number {
  const end = Math.min(cx.end, start + LONGEST_INLINE)
  let depth = 1
  for (let pos = start; pos < end; pos++) {
    const code = cx.char(pos)
    if (code === BACKSLASH) pos++
    else if (code === BACKTICK) {
      const ticks = /^`+/.exec(cx.slice(pos, end))?.[0] ?? '`'
      const close = cx.slice(pos + ticks.length, end).indexOf(ticks)
      pos += ticks.length - 1
      if (close >= 0) pos += close + ticks.length
    } else if (code === OPEN) depth++
    else if (code === CLOSE && --depth === 0) return pos
  }
  return -1
}

let isInside = false // a footnote holds no other, as for Pandoc

function parseInline(cx: InlineContext, next: number, pos: number): number {
  if (isInside || next !== HAT || cx.char(pos + 1) !== OPEN) return -1
  const start = pos + 2
  const close = closingBracket(cx, start)
  if (close < 0 || cx.slice(start, close).trim() === '') return -1
  isInside = true
  const words = cx.parser.parseInline(cx.slice(start, close), start)
  isInside = false
  return cx.addElement(
    cx.elt('InlineFootnote', pos, close + 1, [
      cx.elt('FootnoteSign', pos, start),
      ...words,
      cx.elt('FootnoteSign', close, close + 1),
    ])
  )
}

// ---------------------------------------------------------------------------
// [^1]: what it says

/** The length of "[^1]:" where such a text begins, else 0. */
function startOfText(line: Line): number {
  if (line.next !== OPEN || line.indent >= line.baseIndent + INDENT) return 0
  const rest = line.text.slice(line.pos, line.pos + LONGEST_LABEL)
  return TEXT.exec(rest)?.[0].length ?? 0
}

function parseText(cx: BlockContext, line: Line): null | false {
  const length = startOfText(line)
  if (length === 0) return false
  const from = cx.lineStart + line.pos
  cx.startComposite('Footnote', line.pos, INDENT)
  cx.addElement(cx.elt('FootnoteSign', from, from + length))
  const spaces = /^[ \t]*/.exec(line.text.slice(line.pos + length))?.[0].length
  line.moveBase(line.pos + length + (spaces ?? 0))
  return null
}

/** The next line belongs to it if it is blank or indented. */
function goesOn(_: BlockContext, line: Line, indent: number): boolean {
  const isBlank = line.next < 0
  if (!isBlank && line.indent < line.baseIndent + indent) return false
  line.moveBaseColumn(line.baseIndent + indent)
  return true
}

export const footnoteSyntax: MarkdownConfig = {
  defineNodes: [
    'FootnoteRef',
    'InlineFootnote',
    'FootnoteSign',
    { name: 'Footnote', block: true, composite: goesOn },
  ],
  parseInline: [
    { name: 'FootnoteRef', parse: parseMark, before: 'Link' },
    { name: 'InlineFootnote', parse: parseInline, before: 'Emphasis' },
  ],
  parseBlock: [
    {
      name: 'Footnote',
      parse: parseText,
      endLeaf: (_, line) => startOfText(line) > 0,
      before: 'LinkReference',
    },
  ],
}
