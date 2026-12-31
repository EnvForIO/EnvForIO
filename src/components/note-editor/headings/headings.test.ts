import { acceptCompletion, currentCompletions } from '@codemirror/autocomplete'
import { ChangeSet, Transaction } from '@codemirror/state'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { HeadingChange } from '@/lib/tauri-bindings'
import type { LinkSuggestion } from '../host'
import { openWith, replaceAll } from '../find/actions'
import { openNote } from '../test-editor'
import { goToHeading } from './go'
import { together } from './pairs'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

// ---------------------------------------------------------------------------
// The words of a heading are changed

function watched(text: string) {
  const told: HeadingChange[] = []
  const note = openNote(text, { onHeadingChanged: c => told.push(c) })
  const leave = () => {
    note.view.dispatch({ selection: { anchor: note.view.state.doc.length } })
    vi.runAllTimers()
    return renamed()
  }
  const renamed = () =>
    told.flatMap(({ before, after, now }) =>
      before.flatMap(({ words }, i) => {
        const is = after[now[i] ?? -1]?.words
        return is === undefined || is === words ? [] : [[words, is]]
      })
    )
  return { ...note, told, leave, renamed }
}

it('tells once, when the cursor has left the heading', () => {
  const { type, told, leave } = watched('# A\n\n## Loss|\n\ntext')
  type(' of all')
  vi.runAllTimers()
  expect(told).toEqual([])
  expect(leave()).toEqual([['Loss', 'Loss of all']])
  expect(told[0]?.before.map(h => h.words)).toEqual(['A', 'Loss'])
  expect(leave()).toHaveLength(1)
})

it('tells when the note is closed', () => {
  const { view, type, told } = watched('## Loss|')
  type('es')
  view.destroy()
  vi.runAllTimers()
  expect(told).toHaveLength(1)
})

it('says nothing of what is no other name', () => {
  // A new one, code, a deleted one, one without a change in the end, a level.
  const fresh = watched('text\n|\nmore')
  fresh.type('## New')
  expect(fresh.leave()).toEqual([])
  const code = watched('```\n# a|\n```\n')
  code.type('b')
  expect(code.leave()).toEqual([])
  const gone = watched('# Loss|\n\ntext')
  gone.view.dispatch({ changes: { from: 0, to: 6 }, userEvent: 'delete' })
  expect(gone.leave()).toEqual([])
  const same = watched('# Loss|\n\ntext')
  same.type('x')
  same.view.dispatch({ changes: { from: 6, to: 7 }, userEvent: 'delete' })
  expect(same.leave()).toEqual([])
  const level = watched('|# Loss\n\ntext')
  level.type('#')
  expect(level.leave()).toEqual([])
})

it('leaves out what another program changes', () => {
  const { view, type, leave } = watched('# Loss\n\ntext|\n\nend')
  const theirs = ChangeSet.of({ from: 6, insert: 'es' }, view.state.doc.length)
  view.dispatch({
    changes: theirs,
    annotations: Transaction.remote.of(true),
  })
  type('x')
  expect(leave()).toEqual([])
})

it('follows its line when others come above it meanwhile', () => {
  const { view, type, leave } = watched('# Loss|\n\ntext')
  type('es')
  view.dispatch({
    changes: { from: 0, insert: 'new\n# Other\n' },
    annotations: Transaction.remote.of(true),
  })
  expect(leave()).toEqual([['Loss', 'Losses']])
})

it('tells all headings that Replace all changes, at once', () => {
  const { view, told, renamed, undo } = watched(
    'one|\n\n## Loss, one\n\ntext Loss\n\n## Loss two\n\n## End'
  )
  openWith(view, 'Loss')
  replaceAll(view, 'Gain')
  vi.runAllTimers()
  expect(told).toHaveLength(1)
  const both = [
    ['Loss, one', 'Gain, one'],
    ['Loss two', 'Gain two'],
  ]
  expect(renamed()).toEqual(both)
  undo()
  vi.runAllTimers()
  expect(told).toHaveLength(2)
  expect(together(told[0] as HeadingChange, told[1] as HeadingChange)).toEqual({
    before: told[0]?.before,
    after: told[0]?.before,
    now: [0, 1, 2],
  })
})

it('knows which is which in a text that is pasted over them', () => {
  const { view, leave } = watched('# A\n\n## B\n\n## C\n\nend|')
  view.dispatch({
    changes: { from: 0, to: 15, insert: '# A\n\n## New B\n\n## New C' },
    userEvent: 'input.paste',
  })
  expect(leave()).toEqual([
    ['B', 'New B'],
    ['C', 'New C'],
  ])
  const more = watched('## B\n\n## C\n\nend|')
  more.view.dispatch({
    changes: { from: 0, to: 10, insert: '## X\n\n## Y\n\n## Z' },
    userEvent: 'input.paste',
  })
  expect(more.leave()).toEqual([]) // nobody can say which
})

it('knows two that change their words with each other', () => {
  const { view, leave } = watched('# A\n\n# B\n\nend|')
  view.dispatch({
    changes: [
      { from: 2, to: 3, insert: 'B' },
      { from: 7, to: 8, insert: 'A' },
    ],
    userEvent: 'input.replace',
  })
  expect(leave()).toEqual([
    ['A', 'B'],
    ['B', 'A'],
  ])
})

it('puts changes together that another program came between', () => {
  const names = (...all: string[]) => all.map(words => ({ level: 1, words }))
  const first = { before: names('A', 'B'), after: names('X', 'B'), now: [0, 1] }
  const second = {
    before: names('New', 'X', 'B'),
    after: names('New', 'X', 'Y'),
    now: [0, 1, 2],
  }
  expect(together(first, second)).toEqual({
    before: first.before,
    after: second.after,
    now: [1, 2],
  })
})

// ---------------------------------------------------------------------------
// Going there

it('lights up the heading and leaves the cursor', () => {
  const { view } = openNote('one|\n\n## The *loss*\n\ntext')
  expect(goToHeading(view, 'the loss')).toBe(true)
  expect(view.state.selection.main.head).toBe(3)
  expect(view.dom.querySelector('.note-lit')).not.toBeNull()
  vi.runAllTimers()
  expect(view.dom.querySelector('.note-lit')).toBeNull()
  expect(goToHeading(view, 'the gain')).toBe(false)
})

// ---------------------------------------------------------------------------
// Offering them

const offers: Record<string, LinkSuggestion[]> = {
  Pl: [
    { label: 'Plan B', insert: 'Plan B', kind: 'note' },
    { label: 'Plan', insert: 'Plan', kind: 'note' },
  ],
  Plan: [
    { label: 'Plan B', insert: 'Plan B', kind: 'note' },
    { label: 'Plan', insert: 'Plan', kind: 'note' },
  ],
  'Plan#': [
    { label: 'Loss', insert: 'Plan#Loss', kind: 'heading', level: 2 },
    { label: 'Loss', insert: 'Plan#Data#Loss', kind: 'heading', level: 3 },
  ],
  '#': [{ label: 'Here', insert: '#Here', kind: 'heading', level: 1 }],
}

function offering(text: string) {
  const suggestLinks = (query: string) => Promise.resolve(offers[query] ?? [])
  const note = openNote(text, { suggestLinks })
  const listed = async () => {
    await vi.advanceTimersByTimeAsync(300)
    return currentCompletions(note.view.state).map(o => o.label)
  }
  return { ...note, listed }
}

it('goes on to the headings of the note that is picked', async () => {
  const { type, listed, read, view } = offering('see |')
  type('[[Pl')
  expect(await listed()).toEqual(['Plan B', 'Plan'])
  type('#')
  expect(read()).toBe('see [[Plan B#|')
  // Typed to its end, that name is the one meant.
  view.dispatch({ changes: { from: 4, to: 13 }, selection: { anchor: 4 } })
  type('[[Plan')
  await listed()
  type('#')
  expect(read()).toBe('see [[Plan#|')
  expect(await listed()).toEqual(['Loss', 'Loss'])
  acceptCompletion(view)
  expect(read()).toBe('see [[Plan#Loss]]|')
})

it('offers the headings of the note itself', async () => {
  const { type, listed, read, view } = offering('|')
  type('[[#')
  expect(await listed()).toEqual(['Here'])
  acceptCompletion(view)
  expect(read()).toBe('[[#Here]]|')
})

it('keeps the words of a link whose heading is chosen anew', async () => {
  const { type, listed, read, view } = offering('[[Plan||words]] on')
  type('#')
  await listed()
  acceptCompletion(view)
  expect(read()).toBe('[[Plan#Loss|words]]| on')
})

// ---------------------------------------------------------------------------
// Drawing

it('draws the way to a heading as words', () => {
  const { view } = openNote('|\n\n[[Plan#A#Loss]], [[#Data]], [[Plan#A|x#y]]')
  expect(view.contentDOM.textContent).toContain('Plan › A › Loss, Data, x#y')
  view.focus()
  vi.runAllTimers()
  view.dispatch({ selection: { anchor: 6 } })
  expect(view.contentDOM.textContent).toContain('[[Plan#A#Loss]]')
  const table = openNote('|\n\n| a |\n| - |\n| [[Plan#A]] |\n')
  const cell = table.view.contentDOM.querySelector('.note-link')
  expect(cell?.textContent).toBe('Plan › A')
})
