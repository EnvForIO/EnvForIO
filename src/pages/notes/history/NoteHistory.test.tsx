import { beforeEach, expect, it, vi } from 'vitest'
import { commands } from '@/lib/tauri-bindings'
import type { NoteVersions, Summary } from '@/lib/tauri-bindings'
import { editorAt } from '@/api/notes'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  waitForToastsToClose,
} from '@/test/test-utils'
import { Toaster } from '@/components/ui/sonner'
import { NoteHistory } from '.'

const ok = <T,>(data: T) => ({ status: 'ok' as const, data })

vi.mock('@/lib/tauri-bindings', () => ({
  unwrapResult: (r: { status: string; data: unknown; error: unknown }) => {
    if (r.status === 'ok') return r.data
    throw r.error
  },
  commands: {
    listNoteVersions: vi.fn(),
    getNoteVersion: vi.fn(),
    keepNoteVersion: vi.fn(),
    findVersionedNote: vi.fn(),
  },
}))
vi.mock('@/api/notes', () => ({
  afterTyping: (run: () => unknown) => run(),
  editorAt: vi.fn(),
  noteImageUrl: (_: string, path: string) => path,
}))
vi.mock('@/components/note-editor', () => ({
  MarkedNote: ({ parts }: { parts: unknown }) => (
    <pre data-testid="page">{JSON.stringify(parts)}</pre>
  ),
}))
waitForToastsToClose()

const nothing: Summary = {
  wordsAdded: 0,
  wordsRemoved: 0,
  cells: 0,
  rows: 0,
  columnsAdded: 0,
  columnsRemoved: 0,
  tablesAdded: 0,
  tablesRemoved: 0,
  formulas: 0,
  code: 0,
}
const today = new Date().setHours(0, 1, 0, 0)
const yesterday = new Date(today).setDate(new Date(today).getDate() - 1)
const listed: NoteVersions = {
  versions: [
    {
      id: 3,
      at: today,
      by: 'OtherProgram',
      summary: { ...nothing, wordsAdded: 2 },
    },
    {
      id: 2,
      at: yesterday,
      by: 'EnvForIO',
      summary: { ...nothing, wordsRemoved: 1 },
    },
    { id: 1, at: yesterday, by: 'First', summary: null },
  ],
  now: { ...nothing, wordsAdded: 5 },
  sameAsNow: null,
  problem: null,
}
const line = (how: 'Same' | 'Added' | 'Removed', text: string) => ({
  how,
  pieces: [{ how: 'Same' as const, text }],
})

const editor = { now: '', text: () => editor.now, put: vi.fn(), focus: vi.fn() }

beforeEach(() => {
  vi.clearAllMocks()
  editor.now = 'text of now'
  editor.put.mockImplementation((text: string) => {
    editor.now = text
    return true
  })
  vi.mocked(editorAt).mockReturnValue(editor)
  vi.mocked(commands.listNoteVersions).mockResolvedValue(ok(listed))
  vi.mocked(commands.keepNoteVersion).mockResolvedValue(ok(9))
  vi.mocked(commands.findVersionedNote).mockResolvedValue(ok('a.md'))
  vi.mocked(commands.getNoteVersion).mockImplementation(async id =>
    ok({
      text: `text ${id}`,
      comparison:
        id === 1
          ? null
          : {
              summary: { ...nothing, wordsAdded: 2 },
              lines: [
                ...[1, 2, 3, 4].map(n => line('Same', `line ${n}`)),
                line('Added', `new in ${id}`),
              ],
              page: [],
            },
    })
  )
})

const show = async (onClose = vi.fn()) => {
  render(
    <>
      <div data-testid="note" />
      <NoteHistory path="a.md" onClose={onClose} />
      <Toaster />
    </>
  )
  await screen.findByRole('button', { name: /^Now/ })
  return onClose
}

it('lists the versions by day and shows the newest', async () => {
  await show()
  expect(commands.listNoteVersions).toHaveBeenCalledWith('a.md', 'text of now')
  expect(screen.getByRole('button', { name: /^Now/ })).toHaveTextContent(
    '5 words added'
  )
  const newest = screen.getByRole('button', { name: /Changed by another/ })
  expect(newest).toHaveAttribute('aria-current', 'true')
  expect(newest).toHaveTextContent('2 words added')
  expect(newest).toHaveFocus()
  const days = screen.getAllByRole('heading', { level: 3 })
  expect(days.map(day => day.textContent)).toEqual(['Today', 'Yesterday'])

  expect(await screen.findByText('new in 3')).toBeInTheDocument()
  expect(screen.queryByText('line 1')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /unchanged lines/ }))
  expect(screen.getByText('line 1')).toBeInTheDocument()
  // Nobody types into the note below it.
  expect(screen.getByTestId('note')).toHaveAttribute('inert')
})

it('goes through them with the arrow keys, up to the note itself', async () => {
  await show()
  const press = (key: string) =>
    fireEvent.keyDown(document.activeElement as Element, { key })
  press('ArrowDown')
  press('ArrowDown')
  expect(document.activeElement).toHaveTextContent('The first version')
  // Nothing to compare it with, so all of it is shown.
  expect(await screen.findByText(/nothing to compare/)).toBeInTheDocument()
  expect(await screen.findByTestId('page')).toHaveTextContent('text 1')
  press('ArrowUp')
  press('ArrowUp')
  press('ArrowUp')
  expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull()
  expect(screen.getByTestId('note')).not.toHaveAttribute('inert')
})

it('restores the chosen version, and takes that back', async () => {
  await show()
  await screen.findByText('new in 3')
  fireEvent.click(screen.getByRole('button', { name: 'Restore' }))
  await waitFor(() => expect(editor.now).toBe('text 3'))
  expect(commands.keepNoteVersion).toHaveBeenCalledWith('a.md', 'text of now')
  // The note is in sight again, with the cursor in it for Ctrl+Z.
  await waitFor(() => expect(editor.focus).toHaveBeenCalled())
  expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull()
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
  await waitFor(() => expect(editor.now).toBe('text of now'))
})

it('says why a version was not restored, and leaves the note alone', async () => {
  vi.mocked(commands.keepNoteVersion).mockResolvedValue({
    status: 'error',
    error: { type: 'Invalid', message: 'nothing was restored: disk full' },
  })
  await show()
  await screen.findByText('new in 3')
  fireEvent.click(screen.getByRole('button', { name: 'Restore' }))
  expect(await screen.findByText(/Nothing was restored/)).toBeInTheDocument()
  expect(editor.put).not.toHaveBeenCalled()
})

it('has nothing to restore when the note has that text', async () => {
  editor.now = 'text 3'
  await show()
  await screen.findByText('new in 3')
  expect(screen.getByRole('button', { name: 'Restore' })).toBeDisabled()
})

it('says so when there is no version, and closes with Escape', async () => {
  vi.mocked(commands.listNoteVersions).mockResolvedValue(
    ok({ ...listed, versions: [], problem: 'the disk is full' })
  )
  const onClose = await show()
  expect(screen.getByText(/No version yet/)).toBeInTheDocument()
  expect(screen.getByText(/not kept: the disk is full/)).toBeInTheDocument()
  fireEvent.keyDown(screen.getByRole('button', { name: /^Now/ }), {
    key: 'Escape',
  })
  expect(onClose).toHaveBeenCalled()
})
