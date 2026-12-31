import { undo } from '@codemirror/commands'
import type { EditorView } from '@codemirror/view'
import { EditorView as View } from '@codemirror/view'
import { expect, it } from 'vitest'
import { lineChanges } from '../outside'
import { sectionsOf } from '../outline/sections'
import { outlineOf } from '../outline/watch'
import { openNote } from '../test-editor'
import { foldAll } from './commands'
import { foldAgain, foldedKeys, foldsOf, shutSections } from './folds'

const NOTE = '# Note\n\n## A\none\ntwo\n\n## B\nthree\n\n## C\nfour\n'

const fold = (view: EditorView, name: string) =>
  view.dispatch(
    shutSections(
      view.state,
      sectionsOf(view.state.doc).filter(({ text }) => text === name)
    )
  )
const folded = (view: EditorView) =>
  foldedKeys(view.state).map(key => key.split('\n')[0])
const text = (view: EditorView) => view.state.doc.toString()
const at = (view: EditorView, words: string) => text(view).indexOf(words)
const put = (view: EditorView, pos: number, userEvent = 'select') =>
  view.dispatch({ selection: { anchor: pos }, userEvent })

it('folds by key and says how many lines are away', () => {
  const { view, press } = openNote(NOTE.replace('two', 'two|'))
  press('[', true) // without Ctrl nothing happens
  expect(folded(view)).toEqual([])
  fold(view, 'A')
  expect(folded(view)).toEqual(['A'])
  expect(view.contentDOM.textContent).not.toContain('one')
  expect(view.contentDOM.querySelector('.note-folded')?.textContent).toBe(
    '2 lines'
  )
  // The cursor was in it.
  expect(view.state.selection.main.head).toBe(at(view, '## A') + 4)
  expect(text(view)).toBe(NOTE)
})

it('stays folded while the heading is changed, and what is below', () => {
  const { view, type } = openNote(NOTE)
  fold(view, 'A')
  put(view, at(view, '## A') + 4)
  type('nd more')
  expect(folded(view)).toEqual(['And more'])
  put(view, at(view, 'three'))
  type('x')
  expect(folded(view)).toEqual(['And more'])
  expect(text(view)).toBe(
    NOTE.replace('## A', '## And more').replace('three', 'xthree')
  )
})

it('opens instead of deleting what is hidden', () => {
  const { view, press } = openNote(NOTE)
  fold(view, 'A')
  put(view, at(view, '## B'))
  press('Backspace')
  expect(text(view)).toBe(NOTE)
  expect(folded(view)).toEqual([])
  press('Backspace')
  expect(text(view)).toBe(NOTE.replace('two\n\n', 'two\n'))

  const other = openNote(NOTE)
  fold(other.view, 'A')
  put(other.view, at(other.view, '## A') + 4)
  other.press('Delete')
  expect(text(other.view)).toBe(NOTE)
  expect(folded(other.view)).toEqual([])
})

it('does not lose a section when its heading alone is typed over', () => {
  const { view, type } = openNote(NOTE)
  fold(view, 'A')
  const from = at(view, '## A')
  // As three clicks pick it.
  view.dispatch({
    selection: { anchor: from, head: at(view, '## B') },
    userEvent: 'select.pointer',
  })
  expect(view.state.selection.main.to).toBe(from + 4)
  // By key it is picked with what is under it: shown first.
  view.dispatch({
    selection: { anchor: from, head: at(view, '## B') },
    userEvent: 'select',
  })
  type('x')
  expect(text(view)).toBe(NOTE)
  expect(folded(view)).toEqual([])
})

it('deletes a fold that is in the midst of a selection', () => {
  const { view } = openNote(NOTE)
  fold(view, 'A')
  view.dispatch({ selection: { anchor: 0, head: at(view, 'three') } })
  view.dispatch(view.state.replaceSelection(''), {
    userEvent: 'delete.selection',
  })
  expect(text(view)).toBe('three\n\n## C\nfour\n')
})

// ---------------------------------------------------------------------------
// Selections that reach into what is hidden

const THREE = `${NOTE}\n## D\nfive\n`
/** Folds A and B; from `from` to `to`, as Shift with a key picks it. */
function picked(from: string, to: string, offset = 0, event = 'select') {
  const note = openNote(THREE)
  const { view } = note
  fold(view, 'A')
  fold(view, 'B')
  view.dispatch({
    selection: { anchor: at(view, from), head: at(view, to) + offset },
    userEvent: event,
  })
  return note
}
const over = (view: EditorView, insert: string, userEvent: string) =>
  view.dispatch(view.state.replaceSelection(insert), { userEvent })

it.each([
  ['delete.selection', ''],
  ['delete.cut', ''],
  ['input.type', 'x'],
  ['input.paste', 'x'],
  ['input.drop', 'x'],
  ['input', '\n'],
  ['move.drop', ''],
])(
  'shows what %s would take behind the signs of a heading',
  (event, insert) => {
    // Shift+Down from the words of A: the cursor is behind the "## " of B.
    const one = picked('A\n', 'B\n').view
    over(one, insert, event)
    expect(text(one)).toBe(THREE)
    expect(folded(one)).toEqual(['B'])
    // Shift+PageDown or Shift+click over both: then all are shown.
    const two = picked('## A', 'C\n', 0, 'select.pointer').view
    over(two, insert, event)
    expect(text(two)).toBe(THREE)
    expect(folded(two)).toEqual([])
    // Backwards, and with nothing but an empty line more.
    const back = picked('C\n', '\n## A').view
    over(back, insert, event)
    expect(text(back)).toBe(THREE)
  }
)

it('deletes with a selection that has text on both sides, or all', () => {
  const { view } = picked('Note', 'ree')
  over(view, '', 'delete.selection')
  expect(text(view)).toBe(THREE.slice(0, 2) + THREE.slice(THREE.indexOf('ree')))
  const all = picked('# Note', '# Note').view
  all.dispatch({ selection: { anchor: 0, head: THREE.length } })
  over(all, '', 'delete.selection')
  expect(text(all)).toBe('')
  const { view: two } = openNote('# A\na\n# B\nb')
  foldAll(two, true)
  two.dispatch({ selection: { anchor: 0, head: two.state.doc.length } })
  over(two, '', 'delete.selection')
  expect(text(two)).toBe('')
})

it('stays folded while a day typed in it is written out', async () => {
  const { view, type } = openNote('# N\n\n## A\n- [ ] call|\n\n## B\nx\n', {
    today: '2026-12-30',
  })
  type(' tomorrow')
  fold(view, 'A')
  await new Promise(resolve => setTimeout(resolve))
  expect(text(view)).toContain('- [ ] call 2026-12-31\n')
  expect(folded(view)).toEqual(['A'])
})

it('goes over a fold with the arrows and never stops behind it', () => {
  const { view } = openNote(NOTE)
  fold(view, 'A')
  const heading = at(view, '## A') + 4
  const next = at(view, '## B')
  put(view, heading)
  put(view, next - 1) // where Right leads to
  expect(view.state.selection.main.head).toBe(next)
  put(view, next - 1) // Left, or a click behind the heading
  expect(view.state.selection.main.head).toBe(heading)
  expect(folded(view)).toEqual(['A'])
})

it('opens for the cursor, a jump, Undo and another program', () => {
  const { view, type } = openNote(NOTE)
  put(view, at(view, 'two'))
  type('x')
  fold(view, 'A')
  undo(view)
  expect(text(view)).toBe(NOTE)
  expect(folded(view)).toEqual([])

  fold(view, 'A')
  view.dispatch({ effects: View.scrollIntoView(at(view, 'two')) })
  expect(folded(view)).toEqual([])

  fold(view, 'A')
  fold(view, 'B')
  const next = NOTE.replace('two', 'two and more')
  view.dispatch({ changes: lineChanges(NOTE, next) })
  expect(folded(view)).toEqual(['B'])
})

it('never hides what is typed after it, nor what loses its heading', () => {
  const { view, type } = openNote(NOTE)
  fold(view, 'C')
  put(view, view.state.doc.length)
  type('new')
  expect(view.contentDOM.textContent).toContain('new')
  fold(view, 'A')
  const from = at(view, '## B')
  view.dispatch({ changes: { from, to: from + 3 }, userEvent: 'delete' })
  expect(view.contentDOM.textContent).toContain('three')
})

it('opens when Enter is pressed behind the heading', () => {
  const { view, press } = openNote(NOTE)
  fold(view, 'A')
  put(view, at(view, '## A') + 4)
  press('Enter')
  expect(folded(view)).toEqual([])
  expect(text(view)).toBe(NOTE.replace('## A\n', '## A\n\n'))
})

it('folds all, opens those around a heading one goes to, and remembers', () => {
  const { view } = openNote('# T\n\n## A\na\n### B\nb\n### C\nc\n## D\nd\n')
  foldAll(view, true)
  expect(folded(view)).toEqual(['A', 'B', 'C', 'D'])
  outlineOf(view).goToSection('C\n1')
  expect(folded(view)).toEqual(['B', 'C', 'D'])
  const keys = foldedKeys(view.state)
  const again = openNote(`new\n\n${text(view)}`)
  again.view.dispatch({ effects: foldAgain(again.view.state, keys) })
  expect(folded(again.view)).toEqual(['B', 'C', 'D'])
  foldAll(view, false)
  expect(foldsOf(view.state)).toEqual([])
})
