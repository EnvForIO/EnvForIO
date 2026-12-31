/**
 * How far the parser has read a note. It reads on in the background, so on a
 * busy computer the tree of a long note can end in the middle: what comes
 * behind looks like plain text, a list like one with fewer items.
 *
 * To draw from that is fine, it is drawn again. Whoever changes the text by
 * the tree, or writes elsewhere by it, asks here first, and waits or leaves
 * it alone when the part that matters is not read.
 */
import { ensureSyntaxTree, forceParsing } from '@codemirror/language'
import type { EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import type { SyntaxNode, Tree } from '@lezer/common'
import { toast } from 'sonner'
import i18n from '@/i18n/config'

const FOR_A_KEY = 50 // ms; the next one comes soon
const WHEN_ASKED = 5000 // ms, for what was asked for by a click
const SLICE = 20 // ms of reading, then others may do something
const MOST_SLICES = 1000

/** The tree as far as `pos` at least, or null: then nothing is known. */
export const treeAt = (
  state: EditorState,
  pos: number,
  patience = FOR_A_KEY
): Tree | null => ensureSyntaxTree(state, pos, patience)

export const wholeTree = (
  state: EditorState,
  patience = WHEN_ASKED
): Tree | null => ensureSyntaxTree(state, state.doc.length, patience)

/** The same when all of the list, quote or footnote around `pos` is in it:
 *  one that is cut off looks as if it ended there. */
export function treeAround(state: EditorState, pos: number): Tree | null {
  const { length } = state.doc
  for (let to = pos; ;) {
    const tree = treeAt(state, to)
    if (!tree || tree.length >= length) return tree
    let node: SyntaxNode | null = tree.resolveInner(pos, -1)
    while (node.parent?.parent) node = node.parent
    // The last one may only seem to end.
    if (!node.parent || node.nextSibling) return tree
    if (to >= length) return tree
    to = Math.min(length, Math.max(node.to, to) + 2000)
  }
}

/** Reads all of it, and everything that follows from the tree. */
export const readWhole = (view: EditorView, patience = WHEN_ASKED): boolean =>
  forceParsing(view, view.state.doc.length, patience)

/** For what was asked for by hand: says so when it cannot be done yet. */
export function isReadyToChange(view: EditorView): boolean {
  if (readWhole(view)) return true
  sayNotRead()
  return false
}

export const sayNotRead = (): void =>
  void toast(i18n.t('noteEditor.stillReading'))

/** Reads these on bit by bit, and calls `then` once it has come to the end of
 *  all: at once if it has. Never, if that takes too long. */
export function whenRead(
  states: readonly EditorState[],
  then: () => void,
  slices = MOST_SLICES
): void {
  if (states.every(state => wholeTree(state, SLICE))) then()
  else if (slices > 0) setTimeout(() => whenRead(states, then, slices - 1))
}
