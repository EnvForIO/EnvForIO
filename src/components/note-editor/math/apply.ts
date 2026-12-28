/** The edits that typing in a formula makes, as steps in the undo history. */
import { isolateHistory } from '@codemirror/commands'
import { EditorSelection, type TransactionSpec } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { places } from './expand'
import { remember } from './places'

/** One step of its own, so that one Ctrl+Z takes back just this. */
export function step(view: EditorView, spec: TransactionSpec): void {
  view.dispatch({
    ...spec,
    annotations: isolateHistory.of('full'),
    scrollIntoView: true,
  })
}

/** Replaces from..to by a template and puts the cursor in its first place. */
export function insertTemplate(
  view: EditorView,
  from: number,
  to: number,
  template: string
): void {
  const { text, at } = places(template)
  const end = from + text.length
  step(view, {
    changes: { from, to, insert: text },
    selection: { anchor: from + (at[0] ?? text.length) },
    effects: remember.of({
      at: at.map(offset => from + offset),
      commandEnd: /\\[a-zA-Z]+$/.test(text) ? end : undefined,
      template: { from, to: end },
    }),
    userEvent: 'input.complete',
  })
}

export function insertPair(
  view: EditorView,
  open: string,
  close: string
): boolean {
  view.dispatch(
    view.state.changeByRange(({ from, to }) => ({
      changes: [
        { from, insert: open },
        { from: to, insert: close },
      ],
      range: EditorSelection.range(from + open.length, to + open.length),
    })),
    { userEvent: 'input.type' }
  )
  return true
}

export function moveTo(view: EditorView, anchor: number): boolean {
  view.dispatch({
    selection: { anchor },
    scrollIntoView: true,
    userEvent: 'select',
  })
  return true
}
