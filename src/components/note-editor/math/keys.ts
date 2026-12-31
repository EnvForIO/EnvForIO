/**
 * The keys that mean more inside a formula: Tab and Shift+Tab between the
 * empty places, Enter for the next row of a matrix, Backspace in an empty pair.
 */
import { type EditorView, keymap } from '@codemirror/view'
import { insertTemplate } from './apply'
import { CLOSER } from './brackets'
import { formulaAt, type Formula, inQuote } from './context'
import { newLine } from './own'
import { memory } from './places'
import { rowBreak } from './rows'

/** After the formula; a block's cursor goes to the line below it. */
function leave(view: EditorView, formula: Formula): boolean {
  const atEnd = formula.block && formula.to === view.state.doc.length
  view.dispatch({
    changes: atEnd ? { from: formula.to, insert: '\n' } : [],
    selection: { anchor: formula.to + (formula.block ? 1 : 0) },
    scrollIntoView: true,
    userEvent: atEnd ? 'input' : 'select',
  })
  return true
}

function nextPlace(view: EditorView): boolean {
  const { head } = view.state.selection.main
  const formula = formulaAt(view.state, head)
  if (!formula) return false
  const next = view.state.field(memory).places.find(p => p.from > head)
  // Without a place ahead, Tab steps out: of the brackets, then the formula.
  const bracket = /^\\?[)\]}]/.exec(view.state.sliceDoc(head, formula.end))
  if (!next && !bracket) return leave(view, formula)
  const anchor = next?.to ?? head + (bracket?.[0].length ?? 0)
  view.dispatch({ selection: { anchor }, scrollIntoView: true })
  return true
}

function previousPlace(view: EditorView): boolean {
  const { head } = view.state.selection.main
  const formula = formulaAt(view.state, head)
  if (!formula) return false
  const { places } = view.state.field(memory)
  const previous = places.filter(p => p.to < head).at(-1)
  const anchor = previous?.to ?? formula.start
  view.dispatch({ selection: { anchor }, scrollIntoView: true })
  return true
}

function newRow(view: EditorView): boolean {
  const { state } = view
  const { head, empty } = state.selection.main
  const formula = empty ? formulaAt(state, head) : null
  if (!formula) return false
  const before = state.sliceDoc(formula.start, head)
  const after = state.sliceDoc(head, formula.end)
  // Enter after $$: the line is already there.
  const fresh = state.field(memory).justNow.template !== undefined
  if (fresh && formula.block && (before + after).trim() === '') return true
  const row = rowBreak(before, after, formula.block)
  if (!row) return false
  const insert = formula.block ? inQuote(state, head, row.insert) : row.insert
  insertTemplate(view, head - row.before, head + row.after, insert)
  return true
}

/** Backspace in an empty pair takes both. */
function deletePair(view: EditorView): boolean {
  const { state } = view
  const { head, empty } = state.selection.main
  const formula = empty ? formulaAt(state, head) : null
  if (!formula) return false
  const before = state.sliceDoc(formula.start, head)
  const open = before.at(-1) ?? ''
  const closer = CLOSER[open]
  if (!closer || state.sliceDoc(head, head + 1) !== closer) return false
  view.dispatch({
    changes: { from: head - 1, to: head + 1 },
    userEvent: 'delete.backward',
  })
  return true
}

export const mathKeys = keymap.of([
  { key: 'Tab', run: nextPlace, shift: previousPlace },
  { key: 'Enter', run: view => newLine(view) || newRow(view) },
  { key: 'Backspace', run: deletePair },
])
