import { beforeEach, expect, it, vi } from 'vitest'
import type { EditorHandle } from '@/components/note-editor'
import type { NoteOutline } from '@/components/note-editor/host'
import { Watched } from '@/components/note-editor/watched'
import { act, fireEvent, render, screen } from '@/test/test-utils'
import { Outline } from './Outline'
import { sectionLink } from './section-link'

const { suggestNoteLinks, copyText } = vi.hoisted(() => ({
  suggestNoteLinks: vi.fn(),
  copyText: vi.fn().mockResolvedValue(true),
}))
vi.mock('@/api/notes', () => ({ suggestNoteLinks }))
vi.mock('@/lib/copy', () => ({ copyText }))

const heading = (text: string, more = {}) => ({
  key: `${text}\n1`,
  text,
  depth: 0,
  todos: 0,
  isAway: false,
  ...more,
})
const three: NoteOutline = {
  headings: [
    heading('Method'),
    heading('Loss', { depth: 1, todos: 2 }),
    heading('Results'),
  ],
  here: 'Loss\n1',
  canFold: true,
}

function show(value: NoteOutline) {
  const outline = new Watched(value)
  const editor = {
    outline,
    focus: vi.fn(),
    goToSection: vi.fn(),
    foldAll: vi.fn(),
  } as unknown as EditorHandle
  const onGone = vi.fn()
  render(<Outline path="a/Note.md" editor={editor} onGone={onGone} />)
  return { outline, editor, onGone }
}

beforeEach(() => {
  suggestNoteLinks.mockReset().mockResolvedValue([])
})

it('shows where one is and leads to a heading', () => {
  const { editor, outline, onGone } = show(three)
  const row = (name: string) => screen.getByText(name).closest('button')
  expect(row('Loss')).toHaveAttribute('aria-current', 'location')
  expect(
    screen.getByLabelText('2 open to-dos in this section')
  ).toHaveTextContent('2')
  fireEvent.click(screen.getByText('Results'))
  expect(editor.goToSection).toHaveBeenCalledWith('Results\n1')
  expect(onGone).toHaveBeenCalled()

  act(() => outline.set({ ...three, here: 'Results\n1' }))
  expect(row('Results')).toHaveAttribute('aria-current', 'location')
  expect(row('Loss')).not.toHaveAttribute('aria-current')
})

it('is one stop for Tab, and the arrows go through it', () => {
  show(three)
  const row = screen.getByText('Loss').closest('button')
  expect(row).toHaveAttribute('tabindex', '0')
  row?.focus()
  fireEvent.keyDown(row as HTMLElement, { key: 'ArrowDown' })
  expect(document.activeElement).toHaveTextContent('Results')
})

it('does not lose the focus with a row or with all of it', () => {
  const { editor, outline } = show(three)
  act(() => screen.getByText('Loss').closest('button')?.focus())
  const [method, , results] = three.headings
  const headings = [method, results].filter(h => h !== undefined)
  act(() => outline.set({ ...three, headings, here: 'Method\n1' }))
  expect(document.activeElement).toHaveTextContent('Method')
  act(() => outline.set({ headings: [], here: null, canFold: false }))
  expect(editor.focus).toHaveBeenCalledWith(true)
})

it('keeps the button that has the focus when another row is pointed at', () => {
  show(three)
  act(() => screen.getByText('Loss').closest('button')?.focus())
  const link = screen.getByLabelText('Copy a link to this section')
  act(() => link.focus())
  fireEvent.pointerEnter(
    screen.getByText('Results').closest('.outline-item') as Element
  )
  expect(link).toHaveFocus()
})

it('gives the focus to the text when a heading is gone meanwhile', () => {
  const { editor } = show(three)
  vi.mocked(editor.goToSection)?.mockReturnValue(false)
  fireEvent.click(screen.getByText('Results'))
  expect(editor.focus).toHaveBeenCalledWith(true)
})

it('is not there for a note without headings', () => {
  show({ headings: [], here: null, canFold: false })
  expect(screen.queryByText('Outline')).not.toBeInTheDocument()
})

it('folds all, and opens all once they are', () => {
  const { editor, outline } = show(three)
  fireEvent.click(screen.getByLabelText('Fold all sections'))
  expect(editor.foldAll).toHaveBeenLastCalledWith(true)
  act(() => outline.set({ ...three, canFold: false }))
  fireEvent.click(screen.getByLabelText('Unfold all sections'))
  expect(editor.foldAll).toHaveBeenLastCalledWith(false)
})

it('makes the link to a section as the suggestions would', async () => {
  expect(await sectionLink('a/Note.md', 'Loss a b 2')).toBe(
    '[[Note#Loss a b 2]]'
  )
  suggestNoteLinks.mockResolvedValue([
    { kind: 'note', label: 'Note', insert: 'a/Note' },
    { kind: 'note', label: 'Note', insert: 'b/Note' },
  ])
  expect(await sectionLink('a/Note.md', 'Loss')).toBe('[[a/Note#Loss]]')
})
