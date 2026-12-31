/**
 * While the properties show as rows, nothing done in the text reaches them:
 * what one types with the cursor above it goes below, Backspace at the start
 * of the text stops there, and Ctrl+A takes the text only. So no key can break
 * the `---` lines that nobody sees. The rows write through `change.ts`; what
 * other programs change, Undo and "Replace all" pass, too.
 *
 * What an input method writes is never changed on its way: it would lose the
 * thread and leave a letter behind. So before it begins the cursor is brought
 * to where it can write (`beforeComposing`).
 */
import {
  Annotation,
  type ChangeSpec,
  EditorSelection,
  EditorState,
  Prec,
  type Transaction,
  type TransactionSpec,
} from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { propertiesOf } from './read'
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

const topGuard = EditorState.transactionFilter.of(tr => {
  const state = tr.startState
  const { top } = shownOf(state)
  if (!top || !(tr.docChanged || tr.selection)) return tr
  const start = textStart(state)
  if (!tr.docChanged) {
    const { newSelection } = tr
    const isBelow = newSelection.ranges.every(({ from }) => from >= start)
    return isBelow ? tr : [tr, { selection: clipped(newSelection, start) }]
  }
  if (!isTyped(tr) || tr.isUserEvent('input.type.compose')) return tr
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

/** Those that got a line for a word that is not there yet. */
const made = new WeakSet<EditorView>()

/** Given up, it leaves no empty line behind. */
function takeRoom(view: EditorView): void {
  if (!made.delete(view)) return
  const { doc } = view.state
  const top = propertiesOf(doc)
  if (!top || doc.length !== top.to + 1) return
  view.dispatch({
    changes: { from: top.to, to: doc.length },
    userEvent: 'delete',
    annotations: byRows.of(true),
  })
}

function makeRoom(view: EditorView): void {
  const { state } = view
  const { top } = shownOf(state)
  if (!top || state.readOnly) return
  const { from, to } = state.selection.main
  const start = textStart(state)
  if (top.to === state.doc.length) {
    made.add(view)
    view.dispatch({
      changes: { from: top.to, insert: '\n' },
      selection: { anchor: top.to + 1 },
      userEvent: 'input',
      annotations: byRows.of(true),
    })
  } else if (from < start)
    view.dispatch({ selection: { anchor: start, head: Math.max(to, start) } })
}

const isOfText = (view: EditorView, event: Event) =>
  event.target === view.contentDOM

/** The key that begins a word comes before the input method; where there is no
 *  key, as with handwriting, its beginning has to do. */
const beforeComposing = Prec.highest(
  EditorView.domEventHandlers({
    keydown(event, view) {
      if (event.keyCode === 229 && !event.isComposing && isOfText(view, event))
        makeRoom(view)
      return false
    },
    compositionstart(event, view) {
      if (isOfText(view, event)) makeRoom(view)
      return false
    },
    compositionend(event, view) {
      // CodeMirror reads what is there a moment later.
      if (isOfText(view, event)) setTimeout(() => takeRoom(view), 100)
      return false
    },
  })
)

export const guard = [topGuard, beforeComposing]
