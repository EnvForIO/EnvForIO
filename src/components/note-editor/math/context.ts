/** Where the cursor stands: in a formula, in code, or in plain text. */
import type { EditorState } from '@codemirror/state'
import type { SyntaxNode } from '@lezer/common'

import { treeAt } from '../markdown/reading'

export interface Formula {
  /** The formula with its dollars, or what else is around it. */
  from: number
  to: number
  /** Only what is between them. */
  start: number
  end: number
  /** LaTeX's own `\begin{align} … \end{align}`: these are a part of it. */
  isOwn: boolean
  /** Has its own lines, so it may hold line breaks. */
  block: boolean
  /** Set large, as $$...$$ is even within a line. */
  display: boolean
}

export function formulaOf(node: SyntaxNode): Formula | null {
  const dollars = node.getChildren('MathMark')
  const isRound = dollars.length === 0 // \( … \)
  const [open, close] = isRound ? node.getChildren('TexMark') : dollars
  if (!open || !close) return null // not closed yet
  const isBlock = node.name === 'BlockMath'
  return {
    from: node.from,
    to: node.to,
    start: open.to,
    end: close.from,
    isOwn: open.to - open.from > 2,
    block: isBlock,
    display: isBlock || (!isRound && open.to - open.from === 2),
  }
}

/** Undefined when the parser had no time to come there. */
function ancestor(
  state: EditorState,
  pos: number,
  names: string[]
): SyntaxNode | null | undefined {
  const tree = treeAt(state, pos)
  if (!tree) return undefined
  for (const side of [-1, 1] as const) {
    let node: SyntaxNode | null = tree.resolveInner(pos, side)
    while (node && !names.includes(node.name)) node = node.parent
    if (node) return node
  }
  return null
}

/** The formula whose inside holds `pos`, or null. */
export function formulaAt(state: EditorState, pos: number): Formula | null {
  const node = ancestor(state, pos, ['InlineMath', 'BlockMath'])
  const formula = node && formulaOf(node)
  return formula && pos >= formula.start && pos <= formula.end ? formula : null
}

/** Also in one that has no end yet, and in the definition of a command. */
export const inTex = (state: EditorState, pos: number): boolean =>
  formulaAt(state, pos) !== null ||
  ancestor(state, pos, ['OpenMath', 'MathDefinitions']) !== null

/** Also true while nobody knows: who asks would change or offer something,
 *  and text in code stays as it is typed. */
export function inCode(state: EditorState, pos: number): boolean {
  const code = ['InlineCode', 'FencedCode', 'CodeBlock']
  return ancestor(state, pos, code) !== null
}

/** How long `\end{align}` is: a comment may stand behind it. */
const endOf = (state: EditorState, { end, to }: Formula) =>
  /^\\end\{[^}]*\}/.exec(state.sliceDoc(end, to))?.[0].length ?? 0

/** The TeX of a formula, without the marks of a quote it stands in. With its
 *  `\begin` and `\end` when those are LaTeX's own. */
export function formulaTex(state: EditorState, formula: Formula): string {
  const { isOwn } = formula
  const tex = isOwn
    ? state.sliceDoc(formula.from, formula.end + endOf(state, formula))
    : state.sliceDoc(formula.start, formula.end)
  const quoted = /^\s*>/.test(state.doc.lineAt(formula.from).text)
  if (quoted && formula.block)
    return tex.replace(/^[ \t]*(?:>[ \t]?)+/gm, '').trim()
  // In a table a bar has a backslash, which is not a part of the formula.
  const isCell =
    tex.includes('\\|') && ancestor(state, formula.start, ['Table'])
  return (isCell ? tex.replaceAll('\\|', '|') : tex).trim()
}

/** Lines to put in at `pos`: in a quote each has its sign. */
export function inQuote(
  state: EditorState,
  pos: number,
  lines: string
): string {
  const { text } = state.doc.lineAt(pos)
  const sign = /^(?:\s*> ?)+/.exec(text)?.[0] ?? ''
  return lines.replaceAll('\n', `\n${sign}`)
}
