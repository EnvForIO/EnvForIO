/**
 * The numbers of equations, in the notation of pandoc-crossref: a formula
 * with a label, `$$ … $$ {#eq:limit}`, has the next number in the order of the
 * note, and `@eq:limit` refers to it. Where two have the same label the first
 * one counts. The same rules as `domain/notes/equations.rs`; both are tested
 * with `equation_cases.json`.
 */
import { syntaxTree } from '@codemirror/language'
import { type EditorState, Facet, StateField } from '@codemirror/state'
import type { SyntaxNode, Tree } from '@lezer/common'
import { formulaOf, formulaTex } from './context'

export interface Equation {
  number: number
  tex: string
  from: number
}

type Equations = ReadonlyMap<string, Equation>

/** Only a piece of a note is shown: its numbers would not be the note's. */
export const isPiece = Facet.define<true, boolean>({
  combine: given => given.length > 0,
})

const SIGN = '{#eq:'

/** "eq:limit" of the label's node. */
const labelIn = (text: string) => /^\{#(eq:[^\s{}]+)/.exec(text)?.[1] ?? null

export function labelOf(state: EditorState, node: SyntaxNode): string | null {
  const label = node.getChild('EquationLabel')
  return label && labelIn(state.sliceDoc(label.from, label.to))
}

function read(state: EditorState, tree: Tree): Equations {
  const found = new Map<string, Equation>()
  if (state.facet(isPiece)) return found
  const text = state.doc.toString()
  for (let at = -1; (at = text.indexOf(SIGN, at + 1)) >= 0;) {
    const node = tree.resolveInner(at, 1)
    const block = node.name === 'EquationLabel' ? node.parent : null
    const label = block && labelOf(state, block)
    if (!block || !label || found.has(label)) continue
    const formula = formulaOf(block)
    const tex = formula ? formulaTex(state, formula) : ''
    found.set(label, { number: found.size + 1, tex, from: block.from })
  }
  return found
}

export const equationNumbers = StateField.define<{
  tree: Tree
  equations: Equations
}>({
  create(state) {
    const tree = syntaxTree(state)
    return { tree, equations: read(state, tree) }
  },
  update(value, tr) {
    const tree = syntaxTree(tr.state)
    if (!tr.docChanged && tree === value.tree) return value
    return { tree, equations: read(tr.state, tree) }
  },
})

export const equationsOf = (state: EditorState): Equations =>
  state.field(equationNumbers).equations

/** The number of the formula at a `BlockMath` node; null when it has none. */
export function numberAt(state: EditorState, node: SyntaxNode): number | null {
  const label = labelOf(state, node)
  const equation = label ? equationsOf(state).get(label) : undefined
  return equation?.from === node.from ? equation.number : null
}

/** Whether each label has the number it had. */
export function areSameNumbers(a: Equations, b: Equations): boolean {
  if (a === b) return true
  if (a.size !== b.size) return false
  for (const [label, { number }] of a)
    if (b.get(label)?.number !== number) return false
  return true
}
