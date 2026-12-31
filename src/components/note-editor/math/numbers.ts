/**
 * The formulas of a note and their numbers: one count from its beginning to
 * its end, for LaTeX's own environments (`count.ts`) and for pandoc-crossref's
 * notation, `$$ … $$ {#eq:limit}`. `@eq:limit`, `\eqref{eq:limit}` and
 * `\ref{eq:limit}` refer to either. Where two have the same label the first
 * one counts. The same rules as `domain/notes/equations.rs`; both are tested
 * with `equation_cases.json`.
 *
 * Also which commands hold where (`macros.ts`), as both are read from the top.
 */
import { syntaxTree } from '@codemirror/language'
import { type EditorState, Facet, StateField } from '@codemirror/state'
import type { SyntaxNode, Tree } from '@lezer/common'
import { formulaOf, formulaTex } from './context'
import { Counter, numbersOf, type Numbered, type Sign } from './count'
import {
  drawnOf,
  rowAlone,
  said,
  type Drawn,
  type References,
} from './drawable'
import {
  defined,
  DEFINES,
  type Definition,
  type Macros,
  noMacros,
  takeDefinitions,
} from './macros'
import { scanOf, type Scan } from './scan'

export interface Equation {
  number: string // "3", "3a", or the word of its \tag as TeX
  sign: string // "(3)"
  tex: string
  macros: Macros
  from: number
}

type Equations = ReadonlyMap<string, Equation>

interface NoteMath {
  tree: Tree
  equations: Equations
  /** The formulas on lines of their own, by where each begins. */
  drawn: ReadonlyMap<number, Drawn>
  /** From `at` on these commands hold. */
  macros: readonly { at: number; macros: Macros }[]
  references: References
}

/** Only a piece of a note is shown: its numbers would not be the note's. */
export const isPiece = Facet.define<true, boolean>({
  combine: given => given.length > 0,
})

/** The commands of the whole note, where only a piece of it is shown. */
export const macrosAround = Facet.define<Macros, Macros>({
  combine: ([macros]) => macros ?? noMacros,
})

/** "eq:limit" of the label behind the last dollars. */
export function labelOf(state: EditorState, node: SyntaxNode): string | null {
  const label = node.lastChild
  if (label?.name !== 'EquationLabel') return null
  const text = state.sliceDoc(label.from, label.to)
  return /^\{#(eq:[^\s{}]+)/.exec(text)?.[1] ?? null
}

// ---------------------------------------------------------------------------
// This runs on every key, so what is in a formula is read once.

interface Read {
  scan: Scan
  definitions: Definition[]
}

const KEEP = 3000
const known = new Map<string, Read>()

function readOnce(source: string, isOwn: boolean): Read {
  const key = (isOwn ? '\\' : '$') + source
  let found = known.get(key)
  if (!found) {
    const { tex, definitions } = takeDefinitions(source)
    found = { scan: scanOf(tex, isOwn), definitions }
    if (known.size >= KEEP) known.clear()
    known.set(key, found)
  }
  return found
}

/** The same commands are the same object, to see at once that they are. */
const later = new WeakMap<Macros, Map<string, Macros>>()

function after(before: Macros, source: string, definitions: Definition[]) {
  if (definitions.length === 0) return before
  let all = later.get(before)
  if (!all) later.set(before, (all = new Map<string, Macros>()))
  let next = all.get(source)
  if (!next) all.set(source, (next = defined(before, definitions)))
  if (all.size > 100) all.clear() // while one is typed
  return next
}

const SIGNS = new RegExp(String.raw`\$\$|\\begin\{|\\\[|${DEFINES.source}`, 'g')
const NODES = /^(?:BlockMath|InlineMath|MathDefinitions)$/

function* formulas(text: string, tree: Tree) {
  let done = 0
  for (const { index } of text.matchAll(SIGNS)) {
    if (index < done) continue
    let node: SyntaxNode | null = tree.resolveInner(index, 1)
    while (node && !NODES.test(node.name)) node = node.parent
    if (!node) continue
    done = node.to
    yield node
  }
}

function read(state: EditorState, tree: Tree): NoteMath {
  const equations = new Map<string, Equation>()
  const drawn = new Map<number, Drawn>()
  const snapshots: { at: number; macros: Macros }[] = []
  const counter = new Counter()
  const hasNumbers = !state.facet(isPiece)
  let macros = state.facet(macrosAround)
  const labelled: { numbers: Numbered; from: number }[] = []
  for (const node of formulas(state.doc.toString(), tree)) {
    const formula = formulaOf(node)
    if (node.name !== 'MathDefinitions' && !formula) continue // still open
    const source = formula
      ? formulaTex(state, formula)
      : withoutQuotes(state.sliceDoc(node.from, node.to))
    if (node.name !== 'BlockMath' && !DEFINES.test(source)) continue
    const { scan, definitions } = readOnce(source, formula?.isOwn ?? false)
    const next = after(macros, source, definitions)
    if (next !== macros) snapshots.push({ at: node.from, macros: next })
    macros = next
    if (node.name !== 'BlockMath') continue
    const numbers = hasNumbers
      ? numbersOf(scan, labelOf(state, node), counter)
      : null
    drawn.set(node.from, drawnOf(scan, macros, numbers, counter.labels))
    if (numbers) labelled.push({ numbers, from: node.from })
  }
  // Only now every label is known, also those of formulas further down.
  for (const [from, { scan, macros, numbers }] of drawn)
    if (scan.refs.length > 0 || macros.size > 0)
      drawn.set(from, drawnOf(scan, macros, numbers, counter.labels))
  for (const { numbers, from } of labelled)
    for (const { label, sign, part, row } of numbers.labels) {
      const formula = drawn.get(from)
      if (!formula) continue
      equations.set(label, {
        number: sign.number,
        sign: said(sign),
        tex: row < 0 ? formula.scan.source : rowAlone(formula, part, row),
        macros: formula.macros,
        from,
      })
    }
  return {
    tree,
    equations,
    drawn,
    macros: snapshots,
    references: counter.labels,
  }
}

/** A definition over several lines of a quote. */
const withoutQuotes = (text: string) =>
  text.replace(/\n[ \t]*(?:>[ \t]?)+/g, '\n')

export const equationNumbers = StateField.define<NoteMath>({
  create: state => read(state, syntaxTree(state)),
  update(value, tr) {
    const tree = syntaxTree(tr.state)
    if (!tr.docChanged && tree === value.tree) return value
    return read(tr.state, tree)
  },
})

const mathOf = (state: EditorState): NoteMath | undefined =>
  state.field(equationNumbers, false)

export const equationsOf = (state: EditorState): Equations =>
  state.field(equationNumbers).equations

/** The numbers by label, for `\eqref` within a formula. */
export const referencesOf = (state: EditorState): References =>
  mathOf(state)?.references ?? new Map<string, Sign>()

/** The formula of a `BlockMath` node; null while it is open. */
export const drawnAt = (state: EditorState, from: number): Drawn | null =>
  mathOf(state)?.drawn.get(from) ?? null

/** The commands that hold for a formula that begins at `pos`. */
export function macrosAt(state: EditorState, pos: number): Macros {
  const all = mathOf(state)?.macros ?? []
  let low = 0
  let high = all.length
  while (low < high) {
    const middle = (low + high) >> 1
    if ((all[middle]?.at ?? 0) <= pos) low = middle + 1
    else high = middle
  }
  return all[low - 1]?.macros ?? state.facet(macrosAround)
}

/** Whether the formula at `from` defines commands. */
export const isDefining = (state: EditorState, from: number): boolean =>
  mathOf(state)?.macros.some(({ at }) => at === from) ?? false

/** Whether each label has the number it had. */
export function areSameNumbers(a: Equations, b: Equations): boolean {
  if (a === b) return true
  if (a.size !== b.size) return false
  for (const [label, { sign }] of a)
    if (b.get(label)?.sign !== sign) return false
  return true
}
