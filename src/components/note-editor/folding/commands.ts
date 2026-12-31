/** Folding by key, by the chevron and from the outline. */
import type { EditorState } from '@codemirror/state'
import { EditorView, type KeyBinding } from '@codemirror/view'
import { type Section, sectionAt, sectionsOf } from '../outline/sections'
import { foldsOf, openFolds, shutSections } from './folds'

const foldAt = (state: EditorState, { head }: Section) =>
  foldsOf(state).find(({ from }) => from === head)

export function toggleSection(view: EditorView, section: Section): void {
  const { state } = view
  const fold = foldAt(state, section)
  view.dispatch(fold ? openFolds([fold]) : shutSections(state, [section]))
}

/** The section with the cursor. */
function foldHere(view: EditorView): boolean {
  const { state } = view
  const at = sectionAt(state.doc, state.selection.main.head)
  if (!at || at.lines === 0 || foldAt(state, at)) return at !== null
  view.dispatch(shutSections(state, [at]), { scrollIntoView: true })
  return true
}

function openHere(view: EditorView): boolean {
  const { state } = view
  const at = sectionAt(state.doc, state.selection.main.head)
  const fold = at && foldAt(state, at)
  if (fold) view.dispatch(openFolds([fold]))
  return at !== null
}

export const hasOpen = (state: EditorState): boolean =>
  sectionsOf(state.doc).some(
    section => section.lines > 0 && !foldAt(state, section)
  )

/** What was at the top stays in sight, as far as it is still there. */
export function foldAll(view: EditorView, on: boolean): void {
  const { state } = view
  const top = view.lineBlockAtHeight(view.scrollDOM.scrollTop).from
  const change = on
    ? shutSections(state, sectionsOf(state.doc))
    : openFolds('all')
  view.dispatch(change)
  const from = foldsOf(view.state).find(f => top > f.from && top <= f.to)?.from
  view.dispatch({
    effects: EditorView.scrollIntoView(from ?? top, { y: 'start' }),
  })
}

export const foldKeys: KeyBinding[] = [
  { key: 'Ctrl-Shift-[', mac: 'Cmd-Alt-[', run: foldHere },
  { key: 'Ctrl-Shift-]', mac: 'Cmd-Alt-]', run: openHere },
]
