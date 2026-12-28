/**
 * ==Marked== text, as Obsidian and many others write it. The rules are those
 * of ~~struck~~ text: a space inside the marks ("a == b") makes none.
 */
import { tags } from '@lezer/highlight'
import type { MarkdownConfig } from '@lezer/markdown'

const EQUALS = 61

const Marks = { resolve: 'Highlight', mark: 'HighlightMark' }

export const marking: MarkdownConfig = {
  defineNodes: [
    'Highlight',
    { name: 'HighlightMark', style: tags.processingInstruction },
  ],
  parseInline: [
    {
      name: 'Highlight',
      parse(cx, next, pos) {
        const isPair = next === EQUALS && cx.char(pos + 1) === EQUALS
        // Exactly two: "===" is a rule or a comparison.
        if (!isPair || cx.char(pos + 2) === EQUALS) return -1
        if (cx.slice(pos - 1, pos) === '=') return -1
        const before = cx.slice(pos - 1, pos)
        const after = cx.slice(pos + 2, pos + 3)
        const canOpen = after !== '' && !/\s/.test(after)
        const canClose = before !== '' && !/\s/.test(before)
        return cx.addDelimiter(Marks, pos, pos + 2, canOpen, canClose)
      },
      after: 'Emphasis',
    },
  ],
}
