/**
 * While the properties show as rows, nothing done in the text reaches them:
 * what one types with the cursor above it goes below, Backspace at the start
 * of the text stops there, and Ctrl+A takes the text only. So no key can break
 * the `---` lines that nobody sees. The rows write through `change.ts`; what
 * other programs change, Undo and "Replace all" pass, too.
 */
import {
  Annotation,
  type ChangeSpec,
  EditorSelection,
  EditorState,
  type Transaction,
  type TransactionSpec,
} from '@codemirror/state'
import { shownOf, textStart } from './state'

/** A change made in the rows. */
export const byRows = Annotation.define<true>()

const TYPED = ['input', 'delete', 'move', 'comment']
const PASSES = ['input.replace', 'input.restore']

const isTyped = (tr: Transaction) =>
  !tr.annotation(byRows) &&
  TYPED.some(event => tr.isUserEvent(event)) &&
  !PASSES.some(event => tr.isUserEvent(event))

function clipped(selection: EditorSelection, start: number) {
  const at = (pos: number) => Math.max(pos, start)
  const { ranges, mainIndex } = selection
  return EditorSelection.create(
    ranges.map(({ anchor, head }) =>
      EditorSelection.range(at(anchor), at(head))
    ),
    mainIndex
  )
}

export const topGuard = EditorState.transactionFilter.of(tr => {
  const state = tr.startState
  const { top } = shownOf(state)
  if (!top || !(tr.docChanged || tr.selection)) return tr
  const start = textStart(state)
  if (!tr.docChanged) {
    const { newSelection } = tr
    const isBelow = newSelection.ranges.every(({ from }) => from >= start)
    return isBelow ? tr : [tr, { selection: clipped(newSelection, start) }]
  }
  if (!isTyped(tr)) return tr
  const hasLine = top.to < state.doc.length
  let touches = false
  let cursor = start
  const changes: ChangeSpec[] = []
  tr.changes.iterChanges((fromA, toA, _fromB, _toB, text) => {
    touches ||= fromA < start || !hasLine
    const from = Math.max(fromA, start)
    const to = Math.max(toA, start)
    if (from === to && text.length === 0) return
    // The line of `---` that ends the note has no line below it yet.
    const insert = hasLine || changes.length > 0 ? text : `\n${text.toString()}`
    changes.push({ from, to, insert })
    cursor = to
  })
  if (!touches) return tr
  const made = state.changes(changes)
  const specs: TransactionSpec = {
    changes: made,
    selection: { anchor: made.mapPos(cursor, 1) },
    effects: tr.effects,
    scrollIntoView: tr.scrollIntoView,
  }
  const event = TYPED.find(event => tr.isUserEvent(event))
  return event ? { ...specs, userEvent: event } : specs
})
