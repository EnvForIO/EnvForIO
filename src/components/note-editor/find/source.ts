/**
 * What a place in the text is a part of, by the syntax tree: something drawn
 * in place of its source, which has to be opened to see a match in it, or a
 * name that leads somewhere, which "Replace all" leaves alone.
 */
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import type { EditorState } from '@codemirror/state'
import type { SyntaxNode, SyntaxNodeRef, Tree } from '@lezer/common'
import { citeOf } from '../cite/state'
import { diagramOf } from '../diagrams'
import { formulaOf } from '../math/context'
import { linkTarget } from '../preview/link-target'
import { rowAt, tablesOf } from '../table/tables'
import type { Range } from './pattern'

const overlap = (a: Range, b: Range) => a.from < b.to && a.to > b.from
const isIn = (a: Range, b: Range) => a.from >= b.from && a.to <= b.to
const around = ({ from, to }: Range): Range => ({ from, to })

/** Signs that show only while what they belong to is edited. */
const SIGNS =
  /^(?:EmphasisMark|StrikethroughMark|HighlightMark|CodeMark|Escape|HeaderMark|FootnoteSign)$/

/** The part around `hit` that is drawn as something else, if one is. */
function drawnAs(
  state: EditorState,
  node: SyntaxNodeRef,
  hit: Range
): Range | null {
  switch (node.name) {
    case 'InlineMath':
    case 'BlockMath':
      return formulaOf(node.node) ? around(node) : null
    case 'Citation': {
      // The point behind it is drawn with it: see cite/preview.ts.
      const cite = citeOf(state, node.node)
      return cite && { from: cite.from, to: cite.to + 1 }
    }
    case 'MaybeMath': // drawn where the note has its command
    case 'Properties': // shown as rows
    case 'InlineFootnote':
    case 'HorizontalRule':
      return around(node)
    case 'FencedCode':
      return diagramOf(state, node.node) === null ? null : around(node)
    case 'Task': {
      const item = node.node.parent?.getChild('ListMark')
      const box = node.node.getChild('TaskMarker')
      const drawn = item && box && { from: item.from, to: box.to }
      return drawn && overlap(hit, drawn) ? drawn : null
    }
    case 'Link':
    case 'WikiLink':
    case 'Autolink':
    case 'Image': {
      if (node.name === 'Image') {
        const close = node.node.getChildren('LinkMark')[1]
        const caption = { from: node.from + 2, to: close?.from ?? node.to }
        return isIn(hit, caption) ? null : around(node)
      }
      const link = linkTarget(node.node, (a, b) => state.sliceDoc(a, b))
      return !link || isIn(hit, link) ? null : around(node)
    }
    default: {
      if (!SIGNS.test(node.name)) return null
      const whole = node.node.parent
      return whole && around(whole)
    }
  }
}

/** What has to show its source for `hit` to be seen; null if nothing. */
export function sourceAround(state: EditorState, hit: Range): Range | null {
  const tree = ensureSyntaxTree(state, hit.to, 50) ?? syntaxTree(state)
  let found: Range | null = null
  tree.iterate({
    ...hit,
    enter: node => {
      if (found) return false
      if (overlap(node, hit)) found = drawnAs(state, node, hit)
      return found === null
    },
  })
  return found
}

// ---------------------------------------------------------------------------

/** The hits in the text of a drawn table are those in one of its cells: the
 *  bars and the |---| line are how the file writes it. */
export function withoutBars(
  state: EditorState,
  hits: readonly Range[]
): readonly Range[] {
  const drawn = tablesOf(state).filter(table => !table.source)
  if (drawn.length === 0) return hits
  let at = 0
  return hits.filter(hit => {
    while ((drawn[at]?.to ?? Infinity) <= hit.from) at++
    const table = drawn[at]
    if (!table || !overlap(hit, table)) return true
    const row = state.doc.lineAt(hit.from).number - table.first
    if (row === 1) return false
    const { cells } = rowAt(state, table, row === 0 ? 0 : row - 1)
    return cells.some(cell => isIn(hit, cell))
  })
}

/** What the parser does not know as such. In HTML the addresses, and the names
 *  that addresses lead to. */
const HTML_TAG = /<[a-z][^<>]*>/gi
const HTML_NAME =
  /(?<=\s)(?:href|src|srcset|poster|cite|action|data|id|name)\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+)/gi
/** A picture as Obsidian writes it. */
const PICTURE = /!\[\[[^\]\n]*\]\]/g
/** A tag, as in Obsidian not of numbers alone; and a field of a template. Not
 *  in code or a formula: there they are something else. */
const TAG_OR_FIELD =
  /(?<![\p{L}\p{N}_&/#])#(?=[\p{N}_/-]*\p{L})[\p{L}\p{M}\p{N}_/-]+|\{\{[^{}\n]*\}\}/gu
/** What a formula refers to; the name itself is an `EquationLabel`. */
const REFERENCE = /\\(?:eq)?ref\s*\{[^{}\n]*\}/g
const OTHER_TEXT =
  /^(?:FencedCode|CodeBlock|InlineCode|InlineMath|BlockMath|OpenMath|MathDefinitions|HTMLBlock|HTMLTag)$/

function* otherNames(text: string, tree: Tree): Generator<Range> {
  const at = (from: number, { length }: string) => ({ from, to: from + length })
  for (const { 0: found, index } of text.matchAll(PICTURE))
    yield at(index, found)
  for (const { 0: found, index } of text.matchAll(REFERENCE))
    yield at(index, found)
  for (const { 0: tag, index } of text.matchAll(HTML_TAG))
    for (const { 0: found, index: inTag } of tag.matchAll(HTML_NAME))
      yield at(index + inTag, found)
  for (const { 0: found, index } of text.matchAll(TAG_OR_FIELD)) {
    let node: SyntaxNode | null = tree.resolveInner(index, 1)
    while (node && !OTHER_TEXT.test(node.name)) node = node.parent
    if (!node) yield at(index, found)
  }
}

/** `\sin`, `\,` and `\begin{align}` as a whole. */
const COMMAND = /\\(?:(?:begin|end)\s*\{[^{}\n]*\}|[a-zA-Z@]+|[^\n])/g

interface Name extends Range {
  /** A command, which may be replaced as a whole. */
  command?: string
}

/** The parts of the note that lead somewhere or stand for something: names of
 *  linked notes, addresses, keys of papers, labels, tags and fields, and the
 *  commands in formulas. */
function names(state: EditorState): Name[] {
  const tree = syntaxTree(state)
  const found: Name[] = [...otherNames(state.doc.toString(), tree)]
  tree.iterate({
    enter: node => {
      const { name, from, to } = node
      switch (name) {
        case 'WikiLink': {
          const bar = state.sliceDoc(from, to).indexOf('|')
          found.push({ from, to: bar < 0 ? to : from + bar })
          return false
        }
        case 'Citation':
          for (const part of citeOf(state, node.node)?.parts ?? [])
            found.push(around(part))
          return false
        case 'InlineMath':
        case 'MaybeMath':
        case 'BlockMath':
        case 'OpenMath':
        case 'MathDefinitions':
          for (const { 0: command, index } of state
            .sliceDoc(from, to)
            .matchAll(COMMAND)) {
            const at = from + index
            found.push({ from: at, to: at + command.length, command })
          }
          return true
        case 'URL':
        case 'Autolink':
        case 'LinkLabel':
        case 'EquationLabel':
        case 'FootnoteRef':
        case 'FootnoteSign':
          found.push({ from, to })
          return false
        default:
          return true
      }
    },
  })
  return found.sort((a, b) => a.from - b.from)
}

/** The hits of `words` that "Replace all" may change, and how many it may not.
 *  The note has to be read (`isReadyToChange`), or a link could break. */
export function replaceable(
  state: EditorState,
  hits: readonly Range[],
  words: string
) {
  const kept = names(state)
  // Written with its backslash, a command is meant itself: `\alpha`, but not
  // `\alphabet`, nor `\Alpha` when the case of letters does not count.
  const isMeant = ({ from, command }: Name, hit: Range) =>
    command !== undefined &&
    from >= hit.from &&
    words.startsWith(command, from - hit.from)
  let at = 0
  const free = hits.filter(hit => {
    while ((kept[at]?.to ?? Infinity) <= hit.from) at++
    for (let i = at; (kept[i]?.from ?? Infinity) < hit.to; i++) {
      const name = kept[i]
      if (name && overlap(hit, name) && !isMeant(name, hit)) return false
    }
    return true
  })
  return { free, left: hits.length - free.length }
}
