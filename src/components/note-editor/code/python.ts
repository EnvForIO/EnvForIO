/**
 * Python in a code block: CodeMirror's grammar, with what a note needs of it.
 *
 * - An f-string is a string. The grammar's tag for it is the one notes use for
 *   the source of a formula, which is in the ink of the text.
 * - The name after `@` looks like the function it is.
 * - Copied from a prompt, `>>>` and `...` and what was printed are no Python.
 *   The grammar reads only what stands after the prompts.
 */
import { python as plain, pythonLanguage } from '@codemirror/lang-python'
import { Language, LanguageSupport } from '@codemirror/language'
import {
  type Input,
  Parser,
  NodeType,
  type PartialParse,
  Tree,
  type TreeFragment,
} from '@lezer/common'
import { styleTags, tags as t } from '@lezer/highlight'

type Ranges = readonly { from: number; to: number }[]

const grammar = pythonLanguage.parser.configure({
  props: [
    styleTags({
      FormatString: t.string,
      'Decorator/VariableName Decorator/PropertyName Decorator/At': t.function(
        t.variableName
      ),
      type: t.definitionKeyword, // type Row = list[float]
    }),
  ],
})

const PROMPT = /^\s*(>>>|\.\.\.)( |$)/

/** The code after the prompts, or null if there are none. */
function typed(input: Input, ranges: Ranges): Ranges | null {
  const first = ranges.find(({ from, to }) => input.read(from, to).trim())
  if (!first || !/^\s*>>>( |$|\n)/.test(input.read(first.from, first.to)))
    return null
  const found: { from: number; to: number }[] = []
  let isTyping = false
  for (const { from, to } of ranges) {
    let at = from
    for (const line of input.read(from, to).split(/(?<=\n)/)) {
      const prompt = PROMPT.exec(line.replace(/\n$/, ''))
      // "..." goes on with what was typed; after output it is output.
      isTyping = !!prompt && (prompt[1] === '>>>' || isTyping)
      const start = at + (prompt?.[0].length ?? 0)
      at += line.length
      if (isTyping && start < at) found.push({ from: start, to: at })
    }
  }
  return found.length > 0 ? found : null
}

/** What was code in a tree of a block with prompts, from the tree's start. */
const codeIn = new WeakMap<Tree, Ranges>()

const cut = (ranges: Ranges, from: number, to: number, by: number) =>
  ranges.flatMap(range => {
    const start = Math.max(range.from, from)
    const end = Math.min(range.to, to)
    return start < end ? [{ from: start + by, to: end + by }] : []
  })

/** The pieces of older trees that were made of the same code: a prompt typed
 *  or deleted also decides what the lines below it are. */
function stillFit(fragments: readonly TreeFragment[], code: Ranges) {
  return fragments.filter(({ tree, from, to, offset }) => {
    const known = codeIn.get(tree)
    if (!known) return false
    const was = cut(known, from + offset, to + offset, 0)
    const now = cut(code, from, to, offset)
    return (
      was.length === now.length &&
      was.every((r, i) => r.from === now[i]?.from && r.to === now[i]?.to)
    )
  })
}

/** The tree has to begin and end where the block does, not where the code
 *  after the first prompt does. */
function inPlace(parse: PartialParse, ranges: Ranges, code: Ranges) {
  const from = ranges[0]?.from ?? 0
  const length = (ranges.at(-1)?.to ?? from) - from
  const start = (code[0]?.from ?? from) - from
  return {
    advance() {
      const inner = parse.advance()
      if (!inner) return null
      const tree = new Tree(NodeType.none, [inner], [start], length)
      codeIn.set(tree, cut(code, from, Infinity, -from))
      return tree
    },
    get parsedPos() {
      return parse.parsedPos
    },
    stopAt: (pos: number) => parse.stopAt(pos),
    get stoppedAt() {
      return parse.stoppedAt
    },
  }
}

class PythonParser extends Parser {
  override createParse(
    input: Input,
    fragments: readonly TreeFragment[],
    ranges: Ranges
  ): PartialParse {
    const code = typed(input, ranges)
    if (!code) {
      const plain = fragments.filter(({ tree }) => !codeIn.has(tree))
      return grammar.startParse(input, plain, ranges)
    }
    const pieces = stillFit(fragments, code)
    return inPlace(grammar.startParse(input, pieces, code), ranges, code)
  }
}

export const python = () =>
  new LanguageSupport(
    new Language(pythonLanguage.data, new PythonParser(), [], 'python'),
    plain().support
  )
