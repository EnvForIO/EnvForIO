/** Where the cursor stands: in a formula, in code, or in plain text. */
import type { EditorState } from '@codemirror/state'
import type { SyntaxNode } from '@lezer/common'

import { treeAt } from '../markdown/reading'

export interface Formula {
  /** The formula with its dollars. */
  from: number
  to: number
  /** Only what is between them. */
  start: number
  end: number
  /** Has its own lines, so it may hold line breaks. */
  block: boolean
  /** Set large, as $$...$$ is even within a line. */
  display: boolean
}

export function formulaOf(node: SyntaxNode): Formula | null {
  const [open, close] = node.getChildren('MathMark')
  if (!open || !close) return null // not closed yet
  return {
    from: node.from,
    to: node.to,
    start: open.to,
    end: close.from,
    block: node.name === 'BlockMath',
    display: open.to - open.from === 2,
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

/** Also true while nobody knows: who asks would change or offer something,
 *  and text in code stays as it is typed. */
export function inCode(state: EditorState, pos: number): boolean {
  const code = ['InlineCode', 'FencedCode', 'CodeBlock']
  return ancestor(state, pos, code) !== null
}

/** The TeX of a formula, without the marks of a quote it stands in. */
export function formulaTex(state: EditorState, formula: Formula): string {
  const tex = state.sliceDoc(formula.start, formula.end)
  const quoted = /^\s*>/.test(state.doc.lineAt(formula.from).text)
  if (quoted && formula.block)
    return tex.replace(/^[ \t]*(?:>[ \t]?)+/gm, '').trim()
  // In a table a bar has a backslash, which is not a part of the formula.
  const isCell =
    tex.includes('\\|') && ancestor(state, formula.start, ['Table'])
  return (isCell ? tex.replaceAll('\\|', '|') : tex).trim()
}
