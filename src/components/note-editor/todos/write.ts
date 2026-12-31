/** Changes of the day of a to-do in the text, each one step for Undo. */
import { isolateHistory } from '@codemirror/commands'
import type { ChangeSpec } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { staysFolded } from '../folding/folds'
import { ownDays, wordsOn } from './own'
import { dayIn, todoOn, written } from './read'

function change(view: EditorView, changes: ChangeSpec[]): void {
  if (changes.length === 0) return
  view.dispatch({
    changes,
    userEvent: 'input.day',
    // One that is written out when its section is folded leaves that so.
    annotations: [isolateHistory.of('full'), staysFolded.of(true)],
  })
}

/** What puts the day in words on the line at `pos` as `2027-01-02`. */
function writeOut({ state }: EditorView, pos: number): ChangeSpec[] {
  const line = state.doc.lineAt(pos)
  const words = todoOn(state, line) && wordsOn(state, line)
  if (!words) return []
  const { start, to, day } = words
  const insert = written(day.date, day.isDue)
  return [{ from: start + day.title, to, insert }]
}

export const writeDayAt = (view: EditorView, pos: number) =>
  change(view, writeOut(view, pos))

/** Sets the day of the to-do at `pos`, or takes it away. A day in words goes
 *  with it; `due` stays. */
export function setDay(
  view: EditorView,
  pos: number,
  date: string | null
): void {
  const { state } = view
  const line = state.doc.lineAt(pos)
  const todo = todoOn(state, line)
  if (!todo) return
  const start = line.from + todo.from
  const there = dayIn(todo.words)
  // Only the day itself: what stands before it stays, as in Rust.
  if (there && date !== null)
    return change(view, [
      { from: start + there.from, to: start + there.to, insert: date },
    ])
  const day = there ?? wordsOn(state, line)?.day
  const insert = date === null ? '' : written(date, day?.isDue ?? false)
  const from = start + (day ? day.title : todo.words.length)
  change(view, [{ from, to: line.from + todo.to, insert }])
}

/** Writes out the days typed here on lines the cursor is not on any more;
 *  `all`: the editor is left. */
export function writeTypedDays(view: EditorView, all = false): void {
  const { state } = view
  const { typed } = state.field(ownDays, false) ?? { typed: [] }
  if (typed.length === 0 || view.composing) return
  const left = typed.filter(({ from }) => {
    const line = state.doc.lineAt(from)
    const isOn = state.selection.ranges.some(
      range => range.from <= line.to && range.to >= line.from
    )
    return all || !isOn
  })
  change(
    view,
    left.flatMap(({ from }) => writeOut(view, from))
  )
}

export const leaving = [
  EditorView.updateListener.of(({ docChanged, selectionSet, view, state }) => {
    if (!docChanged && !selectionSet) return
    if (state.field(ownDays).typed.length === 0) return
    queueMicrotask(() => {
      if (view.dom.isConnected) writeTypedDays(view)
    })
  }),
  EditorView.domEventHandlers({
    blur: (_, view) => {
      // Another program is in front: the typing may go on.
      if (view.dom.ownerDocument.hasFocus()) writeTypedDays(view, true)
    },
  }),
]
