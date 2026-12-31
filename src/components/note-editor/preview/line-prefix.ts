/**
 * Lines in lists and quotes: what stands before their text (spaces, "-",
 * "1.", ">") goes into a box of fixed width, one step per level. Wrapped lines
 * then hang under the text, and the text stays put when a mark is shown.
 */
import type { Range, Text } from '@codemirror/state'
import { Decoration } from '@codemirror/view'
import type { SyntaxNode } from '@lezer/common'

interface Prefix {
  level: number
  quotes: number
  /** Where the text starts. */
  end: number
}

// Inclusive, or a check box at its start would stand outside it.
const box = Decoration.mark({ class: 'note-prefix', inclusiveStart: true })
const bullet = Decoration.mark({ class: 'note-bullet' })
const faded = Decoration.mark({ class: 'note-faded' })

export class LinePrefixes {
  private readonly lines = new Map<number, Prefix>() // by start of line
  private readonly marks: Range<Decoration>[] = []

  constructor(private readonly doc: Text) {}

  private grow(at: number, end: number, step: Partial<Prefix>): void {
    const line = this.doc.lineAt(at)
    const now = this.lines.get(line.from) ?? {
      level: 0,
      quotes: 0,
      end: line.from,
    }
    this.lines.set(line.from, {
      level: now.level + (step.level ?? 0),
      quotes: now.quotes + (step.quotes ?? 0),
      end: Math.max(now.end, Math.min(end, line.to)),
    })
  }

  /** The visible lines of a node. */
  private *each(node: SyntaxNode, from: number, to: number) {
    const last = this.doc.lineAt(Math.min(node.to, to)).number
    let n = this.doc.lineAt(Math.max(node.from, from)).number
    for (; n <= last; n++) yield this.doc.line(n)
  }

  quote(node: SyntaxNode, from: number, to: number): void {
    let depth = 1
    for (let up = node.parent; up; up = up.parent)
      if (up.name === 'Blockquote') depth++
    const code = node.getChildren('FencedCode')
    for (const line of this.each(node, from, to)) {
      const signs =
        new RegExp(`^(?:\\s*>){0,${depth}}`).exec(line.text)?.[0] ?? ''
      // Further signs and spaces are the code's own: "> >>> f(1)".
      const isCode = code.some(c => c.from < line.from && line.from <= c.to)
      const rest = line.text.slice(signs.length)
      const spaces = (isCode ? /^ ?/ : /^\s*/).exec(rest)?.[0].length ?? 0
      const end = line.from + signs.length + spaces
      this.grow(line.from, end, { level: 1, quotes: 1 })
      // Each quote fades its own; a line may go on without all of them.
      if (signs.split('>').length <= depth) continue
      const at = line.from + signs.length - 1
      this.marks.push(faded.range(at, at + 1))
    }
  }

  item(node: SyntaxNode, from: number, to: number): void {
    const sign = node.getChild('ListMark')
    if (!sign) return
    const first = this.doc.lineAt(sign.from).from
    for (const line of this.each(node, from, to)) {
      const spaces = /^\s*/.exec(line.text)?.[0].length ?? 0
      const start = line.from === first ? sign.to + 1 : line.from + spaces
      this.grow(line.from, start, { level: 1 })
    }
    const text = this.doc.sliceString(sign.from, sign.to)
    if (sign.from >= from && !/\d/.test(text))
      this.marks.push(bullet.range(sign.from, sign.to))
  }

  /** What a footnote says: its label stands before it. */
  footnote(node: SyntaxNode, from: number, to: number): void {
    const sign = node.getChild('FootnoteSign')
    if (!sign) return
    const first = this.doc.lineAt(sign.from).from
    for (const line of this.each(node, from, to)) {
      const spaces = /^\s*/.exec(line.text)?.[0].length ?? 0
      const start = line.from === first ? sign.to + 1 : line.from + spaces
      this.grow(line.from, start, { level: 1 })
    }
  }

  /** Takes more of the line into the box, as for a check box. */
  extend(at: number, end: number): void {
    this.grow(at, end, {})
  }

  decorations(): Range<Decoration>[] {
    const found = [...this.marks]
    for (const [from, { level, quotes, end }] of this.lines) {
      const style = `--level: ${level}`
      const name = quotes > 0 ? 'note-indented note-quote' : 'note-indented'
      const line = Decoration.line({ class: name, attributes: { style } })
      found.push(line.range(from))
      if (end > from) found.push(box.range(from, end))
    }
    return found
  }
}
