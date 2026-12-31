/**
 * Applies the tools at selected text to the note, by a button or by a key.
 * Each is one step for Undo, and the same words stay selected.
 */
import { isolateHistory } from '@codemirror/commands'
import { type EditorState, EditorSelection, Prec } from '@codemirror/state'
import { type EditorView, keymap } from '@codemirror/view'
import type { SyntaxNode } from '@lezer/common'
import { treeAt } from '../markdown/reading'
import { selectedCells } from '../table/cursor'
import { placeAt, tableAt } from '../table/tables'
import { type Kind, KINDS, looksOf } from './looks'
import {
  isOn,
  readText,
  type TextEdit,
  toggled,
  toggledFormula,
  toggledLink,
} from './toggle'

/** The selected piece of one paragraph, heading or cell. */
export interface Piece {
  /** Where the paragraph begins; the range counts from there. */
  start: number
  text: string
  range: { from: number; to: number }
}

const TEXT = /^(?:Paragraph|ATXHeading\d|Task)$/

/** Null where there is no text to change: over more than one paragraph, in
 *  code and formulas with their own lines, or in what is not read yet. */
export function pieceOf(state: EditorState): Piece | null {
  const { from, to } = state.selection.main
  const piece = (start: number, end: number): Piece | null =>
    from < start || to > end
      ? null
      : {
          start,
          text: state.sliceDoc(start, end),
          range: { from: from - start, to: to - start },
        }
  const table = tableAt(state, from)
  if (table) {
    if (selectedCells(state) || to > table.to) return null
    const { cell } = placeAt(state, table, from)
    return cell && piece(cell.from, cell.end)
  }
  let node: SyntaxNode | null = treeAt(state, to)?.resolveInner(from, 1) ?? null
  while (node && !TEXT.test(node.name)) node = node.parent
  return node && piece(node.from, node.to)
}

export function isPieceOn({ text, range }: Piece, kind: Kind): boolean {
  return isOn(looksOf(text), range, kind)
}

/** Whether the piece lies within a formula or a link. */
export function wholeAround({ text, range }: Piece): 'formula' | 'link' | null {
  const whole = looksOf(text).wholes.find(
    ({ from, to }) => from <= range.from && to >= range.to
  )
  if (!whole) return null
  if (whole.name === 'InlineMath') return 'formula'
  return /Link/.test(whole.name) ? 'link' : null
}

function apply(
  view: EditorView,
  piece: Piece,
  edits: TextEdit[] | null
): boolean {
  if (!edits || edits.length === 0) return false
  const { state } = view
  const changes = state.changes(
    edits.map(({ from, to, insert }) => ({
      from: piece.start + from,
      to: piece.start + to,
      insert,
    }))
  )
  const { from, to } = state.selection.main
  view.focus()
  view.dispatch({
    changes,
    // The words, not the signs that came around them.
    selection: EditorSelection.range(
      Math.min(changes.mapPos(from, 1), changes.mapPos(to, -1)),
      Math.max(changes.mapPos(from, 1), changes.mapPos(to, -1))
    ),
    annotations: isolateHistory.of('full'),
    scrollIntoView: true,
    userEvent: 'input',
  })
  return true
}

export function toggleKind(view: EditorView, kind: Kind): boolean {
  const piece = pieceOf(view.state)
  return (
    piece !== null && apply(view, piece, toggled(piece.text, piece.range, kind))
  )
}

export function toggleFormula(view: EditorView): boolean {
  const piece = pieceOf(view.state)
  return (
    piece !== null &&
    apply(view, piece, toggledFormula(piece.text, piece.range))
  )
}

/** `target` null takes the link away and leaves its text. */
export function toggleLink(view: EditorView, target: string | null): boolean {
  const piece = pieceOf(view.state)
  return (
    piece !== null &&
    apply(view, piece, toggledLink(piece.text, piece.range, target))
  )
}

export const nameOf = ({ text, range }: Piece): string => readText(text, range)

// ---------------------------------------------------------------------------
// Keys. Without a selection they are for the word at the cursor, or for what
// is typed next.

const key =
  (kind: Kind) =>
  (view: EditorView): boolean => {
    const { state } = view
    const { head, empty } = state.selection.main
    if (!empty) {
      toggleKind(view, kind)
      return true // never what the browser has on this key
    }
    if (!pieceOf(state) && state.doc.lineAt(head).length > 0) return true
    const { sign } = KINDS[kind]
    const word = state.wordAt(head)
    if (word && word.from < head && word.to > head) {
      view.dispatch({ selection: { anchor: word.from, head: word.to } })
      toggleKind(view, kind)
      const { from } = view.state.selection.main
      view.dispatch({ selection: { anchor: from + head - word.from } })
      return true
    }
    const isPair =
      state.sliceDoc(head - sign.length, head) === sign &&
      state.sliceDoc(head, head + sign.length) === sign
    view.dispatch({
      changes: isPair
        ? { from: head - sign.length, to: head + sign.length }
        : { from: head, insert: sign + sign },
      selection: { anchor: head + (isPair ? -1 : 1) * sign.length },
      annotations: isolateHistory.of('full'),
      userEvent: 'input',
    })
    return true
  }

// Above the general keys: Ctrl+I selects more of the text there.
export const selectKeys = Prec.high(
  keymap.of([
    { key: 'Mod-b', run: key('bold') },
    { key: 'Mod-i', run: key('italic') },
  ])
)
