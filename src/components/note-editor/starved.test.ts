/**
 * On a very busy computer the parser has read only the beginning of a note.
 * Nothing that changes the text may go by such a half: it waits or leaves the
 * text alone, and does the right thing once there is time (`reading.ts`).
 */
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import type { EditorView } from '@codemirror/view'
import { toast } from 'sonner'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { CitedPaper } from '@/lib/tauri-bindings'
import { addEquation, choosePaper } from './cite/change'
import { change, open, replaceAll, replaceOne } from './find/actions'
import { askForWords, deleteTexts } from './footnotes/write'
import { readWhole } from './markdown/reading'
import { pieceOf, toggleKind } from './select-tools/change'
import { pasteCells } from './table/clipboard'
import { tableAt } from './table/tables'
import { openNote } from './test-editor'
import { feed, starve } from './test-parser'

const { keepCitationKeys, citePaper } = vi.hoisted(() => ({
  keepCitationKeys: vi.fn().mockResolvedValue(null),
  citePaper: vi.fn().mockResolvedValue(null),
}))
vi.mock('@/api/citations', async original => ({
  ...(await original<object>()),
  keepCitationKeys,
  citePaper,
}))

beforeEach(() => {
  vi.clearAllMocks()
  starve()
})
afterEach(() => {
  feed()
  vi.useRealTimers()
  toast.dismiss()
  document.body.replaceChildren()
})

// So long that being asked a few times does not bring the parser through.
const LONG = 'Some words.\n\nMore words.\n\n'.repeat(150)
const text = (view: EditorView) => view.state.doc.toString()
const isHalfRead = ({ state }: EditorView) =>
  syntaxTree(state).length < state.doc.length

/** `^^` is the cursor, as the notes have bars of their own. */
function opened(note: string, props = {}) {
  const at = note.indexOf('^^')
  const all = openNote(`|${note.replace('^^', '')}`, props)
  if (at >= 0) all.view.dispatch({ selection: { anchor: at } })
  return all
}

function half(note: string, props = {}) {
  const all = opened(note, props)
  expect(isHalfRead(all.view)).toBe(true)
  return all
}

it('does not replace all or one before it knows what is a name', () => {
  const note = `${LONG}net [[net]]\n\n| a-b |\n|---|\n| net |\n`
  const { view } = half(note)
  open(view)
  change(view, { text: 'net', isCase: false, isWhole: false }, 0)
  expect(replaceAll(view, 'NN')).toBe(false)
  expect(replaceOne(view, 'N|N')).toBe(false)
  expect(text(view)).toBe(note)
  feed()
  expect(replaceAll(view, 'N|N')).toBe(true)
  expect(text(view)).toMatch(
    /N\|N \[\[net\]\]\n\n\| a-b \|\n\|---\|\n\| N\\\|N/
  )
})

it('leaves the |---| line alone that it had not read', () => {
  const { view } = half(`${LONG}| a-b | c |\n|---|---|\n| 1 | 2 |\n`)
  open(view)
  change(view, { text: '-', isCase: false, isWhole: false }, 0)
  feed()
  replaceAll(view, '+')
  expect(text(view)).toContain('a+b')
  expect(text(view)).toContain('|---|---|')
})

it('gives the chosen paper to every citation, or to none', () => {
  const note = `[@li2020]\n\n${LONG}again [@li2020]\n`
  const { view } = half(note)
  const paper = { key: 'li2020b', reference: 'paper:1' } as CitedPaper
  choosePaper(view, 'li2020', paper)
  expect(text(view)).toBe(note)
  expect(citePaper).not.toHaveBeenCalled()
  feed()
  choosePaper(view, 'li2020', paper)
  expect(text(view)).toBe(note.replaceAll('li2020', 'li2020b'))
})

it('puts no equation into a table, nor takes a label twice', () => {
  const note = `${LONG}| a |\n|---|\n| x^^ |\n| y |\n\n$$\na\n$$ {#eq:1}\n`
  const { view } = half(note)
  const before = text(view)
  addEquation(view)
  expect(text(view)).toBe(before)
  feed()
  addEquation(view)
  expect(text(view)).toContain('| y |\n\n$$\n\n$$ {#eq:2}')
})

it('puts the words of a footnote at the end, not where it had come to', () => {
  const note = `One[^1].\n\n${LONG}| a |\n|---|\n| 1 |\n\nLast.`
  const { view } = half(note)
  const ask = () => askForWords(view, '1', () => new DOMRect())
  ask()
  expect(document.querySelector('textarea')).toBeNull()
  feed()
  ask()
  const write = (words: string) => {
    const field = document.querySelector('textarea') as HTMLTextAreaElement
    field.value = words
    field.dispatchEvent(new InputEvent('input', { bubbles: true }))
  }
  write('said')
  expect(text(view)).toBe(`${note}\n\n[^1]: said`)
})

it('writes the words of a footnote later when it cannot read now', () => {
  const note = `One[^1].\n\n${LONG}Last.`
  feed()
  const { view } = opened(note)
  askForWords(view, '1', () => new DOMRect())
  const field = document.querySelector('textarea') as HTMLTextAreaElement
  vi.useFakeTimers()
  starve()
  // Another program has changed all of it, and nothing is read any more.
  view.dispatch({
    changes: { from: 0, to: 8, insert: `One[^1], new.\n\n${LONG}` },
    userEvent: 'x',
  })
  field.value = 'said'
  field.dispatchEvent(new InputEvent('input', { bubbles: true }))
  expect(text(view)).not.toContain('said')
  feed()
  vi.advanceTimersByTime(500)
  expect(text(view)).toMatch(/Last\.\n\n\[\^1\]: said$/)
})

it('deletes all lines of a footnote or none', () => {
  const note = `${LONG}x\n\n[^1]: one\n\n    two\n\nEnd.\n`
  const { view } = half(note)
  deleteTexts(view, ['1'])
  expect(text(view)).toBe(note)
  feed()
  deleteTexts(view, ['1'])
  expect(text(view)).toBe(`${LONG}x\n\nEnd.\n`)
})

it('does not offer to delete a footnote whose mark it has not read', () => {
  feed()
  vi.useFakeTimers()
  const { view } = opened(`a\n\n${LONG}b[^1]\n\n[^1]: said\n`)
  const isOffered = () =>
    toast
      .getToasts()
      .some(t => 'title' in t && /footnote/i.test(JSON.stringify(t.title)))
  starve()
  view.dispatch({ changes: { from: 0, insert: 'x' }, userEvent: 'input.type' })
  feed()
  vi.advanceTimersByTime(3000)
  expect(isOffered()).toBe(false)
})

it('moves an item with everything under it, or not at all', () => {
  const items = Array.from({ length: 20 }, (_, i) => `  - under ${i}`)
  const note = `${LONG}- one\n- two^^\n${items.join('\n')}\n`
  const { view, press } = half(note)
  const before = text(view)
  press('Tab')
  expect(text(view)).toBe(before)
  feed()
  press('Tab')
  expect(text(view)).toContain('  - two\n    - under 0')
  expect(text(view)).toContain('\n    - under 19')
})

it('keeps a table a table while one types in it', () => {
  feed()
  const note = `${LONG}| a | b |\n|---|---|\n| 1 | 2 |\n\n${LONG}| c |\n|---|\n| 3^^ |\n\nEnd.\n`
  const { view, type } = opened(note)
  readWhole(view)
  expect(tableAt(view.state, view.state.selection.main.head)).not.toBeNull()
  starve()
  type('|x|')
  expect(tableAt(view.state, view.state.selection.main.head)).not.toBeNull()
  expect(text(view)).toMatch(/\| 3\\\|x\\\| +\|/)
  feed()
  readWhole(view)
  const { head } = view.state.selection.main
  expect(tableAt(view.state, head)?.columns).toBe(1)
})

it('types as it is typed where it does not know whether it is code', () => {
  const { view, type } = half(`${LONG}\`\`\`sh\necho \n^^\n\`\`\`\n`)
  type('$')
  type('$')
  expect(text(view)).toBe(`${LONG}\`\`\`sh\necho \n$$\n\`\`\`\n`)
})

it('pastes cells as text where it does not know what is around', () => {
  const { view } = half(`${LONG}- item\n- ^^\n`)
  expect(pasteCells(view, 'a\tb\n1\t2')).toBe(false)
})

it('makes nothing bold in what it has not read', () => {
  const { view } = half(`${LONG}\`\`\`\nmake\n\`\`\`\n`)
  const from = text(view).indexOf('make')
  view.dispatch({ selection: { anchor: from, head: from + 4 } })
  expect(pieceOf(view.state)).toBeNull()
  expect(toggleKind(view, 'bold')).toBe(false)
})

it('tells of changed headings only when all of them are read', async () => {
  const told = vi.fn()
  const note = `## One^^\n\n${LONG}## Two\n\nx\n\n## Three\n`
  const { view, type } = half(note, { onHeadingChanged: told })
  type('s')
  view.dispatch({ selection: { anchor: text(view).length } })
  await new Promise(resolve => setTimeout(resolve, 30))
  expect(told).not.toHaveBeenCalled()
  feed()
  await vi.waitFor(() => expect(told).toHaveBeenCalledOnce())
  expect(told).toHaveBeenCalledWith({
    before: ['One', 'Two', 'Three'].map(words => ({ level: 2, words })),
    after: ['Ones', 'Two', 'Three'].map(words => ({ level: 2, words })),
    now: [0, 1, 2],
  })
})

it('keeps only the keys that were written here', () => {
  vi.useFakeTimers()
  const { view, type } = half(`a ^^\n\n${LONG}b [@there2020x]\n`)
  type('[@here2020x]')
  feed()
  // From here on it is read to the end, with the next key.
  ensureSyntaxTree(view.state, view.state.doc.length, 5000)
  view.dispatch({ changes: { from: 0, insert: 'x' }, userEvent: 'input.type' })
  vi.advanceTimersByTime(3000)
  expect(keepCitationKeys.mock.calls).toEqual([[['here2020x']]])
})
