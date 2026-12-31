/**
 * The properties as one node of the syntax tree, `Properties`, so that nothing
 * in them is taken for Markdown: a `# comment` is no heading there and a list
 * of values no list.
 */
import type { Input } from '@lezer/common'
import type {
  BlockContext,
  MarkdownConfig,
  MarkdownParser,
} from '@lezer/markdown'
import { topOfInput } from './top'

const NAME = 'Properties'

function parseProperties(cx: BlockContext): boolean {
  if (cx.lineStart !== 0 || cx.depth !== 1) return false
  // Whether a line closes them has to be known before the first one is taken,
  // and Lezer lets a block see no further than the next one.
  const { input } = cx as unknown as { input: Input }
  const top = topOfInput(input)
  if (!top) return false
  while (cx.lineStart < top.close && cx.nextLine());
  cx.nextLine()
  cx.addElement(cx.elt(NAME, 0, top.to))
  return true
}

/**
 * `parser` gives the parser this is a part of. Lezer keeps the blocks that did
 * not change, so the first `---` of a note would stay the rule it was before
 * a second one was typed far below. Then all is read anew.
 */
export const propertySyntax = (
  parser: () => MarkdownParser
): MarkdownConfig => ({
  defineNodes: [{ name: NAME, block: true }],
  parseBlock: [
    { name: NAME, parse: parseProperties, before: 'HorizontalRule' },
  ],
  wrap(inner, input, fragments, ranges) {
    const first = fragments.find(({ from, to }) => from === 0 && to > 0)
    if (!first || !topOfInput(input)) return inner
    const isKnown = first.tree.topNode.firstChild?.name === NAME
    return isKnown ? inner : parser().startParse(input, [], ranges)
  },
})
