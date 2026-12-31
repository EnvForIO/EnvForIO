/**
 * What a note cites and what is known of it: the citations in the text, the
 * papers of their keys, and the list of references. The papers come from the
 * database with an effect (`library.ts`); all else follows from the text.
 */
import { syntaxTree } from '@codemirror/language'
import {
  type EditorState,
  type Extension,
  StateEffect,
  StateField,
} from '@codemirror/state'
import type { SyntaxNode, Tree } from '@lezer/common'
import type { Citation, CitedPaper } from '@/lib/tauri-bindings'
import { equationNumbers } from '../math/numbers'
import { listedNames, yearLetters } from './names'
import { citeAt, isLabel, type Cite, type CitePart } from './syntax'

export type Library = ReadonlyMap<string, Citation>

export const setLibrary = StateEffect.define<Library>()

export interface Cites {
  tree: Tree
  all: readonly Cite[]
  /** The keys of papers, each once, in the order of the text. The same array
   *  as long as they are the same. */
  keys: readonly string[]
  library: Library
  /** The papers cited, each once, in the order of the list. */
  papers: readonly CitedPaper[]
  /** Keys that no paper has. */
  lost: readonly string[]
  letters: ReadonlyMap<string, string>
}

/** `[text @a](address)`: the words of a link are not a citation. */
function isInLink(node: SyntaxNode): boolean {
  for (let up = node.parent; up; up = up.parent)
    if (up.name === 'Image' || (up.name === 'Link' && up.getChild('URL')))
      return true
  return false
}

export function citeOf(state: EditorState, node: SyntaxNode): Cite | null {
  if (isInLink(node)) return null
  // With what is before it, by which an `@` is told from an address.
  const start = Math.max(0, node.from - 2)
  const cite = citeAt(state.sliceDoc(start, node.to + 2), node.from - start)
  if (!cite) return null
  const move = ({ from, to, ...part }: CitePart): CitePart => ({
    ...part,
    from: from + start,
    to: to + start,
  })
  return {
    ...cite,
    from: cite.from + start,
    to: cite.to + start,
    parts: cite.parts.map(move),
  }
}

// Only what has an @ or a \ref is looked at in the tree: this runs on every key.
function find(state: EditorState, tree: Tree): Cite[] {
  const text = state.doc.toString()
  const found: Cite[] = []
  let done = -1
  for (const { index: at } of text.matchAll(/@|\\(?:eq)?ref\{/g)) {
    if (at < done) continue
    let node: SyntaxNode | null = tree.resolveInner(at, 1)
    while (node && node.name !== 'Citation') node = node.parent
    const cite = node && citeOf(state, node)
    if (!node || !cite) continue
    found.push(cite)
    done = node.to
  }
  return found
}

/** "rivera2025silence": hardly a person's name, as "@rivera" can be. */
const LOOKS_LIKE_KEY = /^\p{L}[\p{L}_-]*(?:19|20)\d\d\p{L}{3,}/u

/** Whether a key without brackets is one: a name after an @ is not. */
export function isMeant(cite: Cite, library: Library): boolean {
  const key = cite.parts[0]?.key ?? ''
  if (cite.parts[0]?.command) return true
  if (cite.isBracketed || isLabel(key)) return true
  const known = library.get(key)
  return (
    !!known && (known.wasKnown || !!known.paper || LOOKS_LIKE_KEY.test(key))
  )
}

const isSame = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((key, i) => key === b[i])

function withPapers(
  all: readonly Cite[],
  keys: readonly string[],
  library: Library
): Pick<Cites, 'papers' | 'lost' | 'letters'> {
  const meant = new Set(
    all
      .filter(cite => isMeant(cite, library))
      .flatMap(cite => cite.parts)
      .filter(part => !part.command)
      .map(part => part.key)
  )
  const papers = new Map<string, CitedPaper>()
  const lost: string[] = []
  for (const key of keys) {
    const known = library.get(key)
    if (!known || !meant.has(key)) continue
    if (known.paper) papers.set(known.paper.reference, known.paper)
    else lost.push(key)
  }
  const place = (p: CitedPaper) => `${listedNames(p) || p.title} ${p.year}`
  const sorted = [...papers.values()]
    .map(paper => ({ paper, place: place(paper) }))
    .sort((a, b) => a.place.localeCompare(b.place))
    .map(({ paper }) => paper)
  return { papers: sorted, lost, letters: yearLetters(sorted) }
}

function read(state: EditorState, before: Cites | null): Cites {
  const tree = syntaxTree(state)
  const all = find(state, tree)
  const cited = all.flatMap(cite => cite.parts).filter(part => !part.command)
  const found = new Set(cited.map(part => part.key))
  let keys: readonly string[] = [...found].filter(key => !isLabel(key))
  const library = before?.library ?? new Map<string, Citation>()
  if (before && isSame(keys, before.keys)) keys = before.keys
  if (before && keys === before.keys) return { ...before, tree, all }
  return { tree, all, keys, library, ...withPapers(all, keys, library) }
}

const field = StateField.define<Cites>({
  create: state => read(state, null),
  update(value, tr) {
    const isOther = tr.docChanged || syntaxTree(tr.state) !== value.tree
    let next = isOther ? read(tr.state, value) : value
    for (const effect of tr.effects)
      if (effect.is(setLibrary)) {
        const { all, keys } = next
        const library = effect.value
        next = { ...next, library, ...withPapers(all, keys, library) }
      }
    return next
  },
})

export const citeState: Extension = [equationNumbers, field]

export const citesOf = (state: EditorState): Cites => state.field(field)

/** The citation at `pos`, its ends included. */
export const citeAround = (state: EditorState, pos: number): Cite | null =>
  citesOf(state).all.find(cite => cite.from <= pos && cite.to >= pos) ?? null
