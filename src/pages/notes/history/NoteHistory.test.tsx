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
const tree = vi.hoisted(() => ({ notes: ['a.md'] }))
vi.mock('@/api/notes', () => ({
  afterTyping: (run: () => unknown) => run(),
  editorAt: vi.fn(),
  noteImageUrl: (_: string, path: string) => path,
  useNoteTree: () => ({ data: { folders: [], notes: tree.notes } }),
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
  isOn: true,
}
const line = (how: 'Same' | 'Added' | 'Removed', text: string) => ({
  how,
  pieces: [{ how: 'Same' as const, text }],
})

const editor = {
  now: '',
  text: () => editor.now,
  put: vi.fn(),
  show: vi.fn(),
  insert: vi.fn(),
  cite: vi.fn(),
  addEquation: vi.fn(),
}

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
  expect(await screen.findByTestId('page')).toHaveTextContent('text of now')
})

it('restores the chosen version, and takes that back', async () => {
  await show()
  await screen.findByText('new in 3')
  fireEvent.click(screen.getByRole('button', { name: 'Restore' }))
  await waitFor(() => expect(editor.now).toBe('text 3'))
  expect(commands.keepNoteVersion).toHaveBeenCalledWith('a.md', 'text of now')
  // What the note has now is shown, and the keyboard is still here.
  await waitFor(() =>
    expect(screen.getByRole('button', { name: /^Now/ })).toHaveFocus()
  )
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
    ok({
      ...listed,
      versions: [],
      problem: { key: 'error.why.diskFull', values: {}, words: {} },
    })
  )
  const onClose = await show()
  expect(screen.getAllByText(/No version yet/)).toHaveLength(2)
  expect(screen.getByText(/not kept: the disk is full/)).toBeInTheDocument()
  fireEvent.keyDown(document.body, { key: 'Escape' })
  expect(onClose).toHaveBeenCalled()
})

it('takes a restore back with Ctrl+Z, and nothing else', async () => {
  const elsewhere = vi.fn() // where Ctrl+Z undoes the change of a task
  window.addEventListener('keydown', elsewhere)
  await show()
  await screen.findByText('new in 3')
  fireEvent.click(screen.getByRole('button', { name: 'Restore' }))
  await waitFor(() => expect(editor.now).toBe('text 3'))
  const now = await screen.findByRole('button', { name: /^Now/ })
  fireEvent.keyDown(now, { key: 'z', ctrlKey: true })
  await waitFor(() => expect(editor.now).toBe('text of now'))
  fireEvent.keyDown(now, { key: 'z', ctrlKey: true })
  expect(editor.put).toHaveBeenCalledTimes(2)
  expect(elsewhere).not.toHaveBeenCalled()
  window.removeEventListener('keydown', elsewhere)
})

it('goes when another program took the note away', async () => {
  tree.notes = ['renamed in Explorer.md']
  const onClose = await show()
  expect(onClose).not.toHaveBeenCalled()
  await waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 5000 })
  tree.notes = ['a.md']
})

it('takes turns in a narrow window, with a way back', async () => {
  const width = window.innerWidth
  window.innerWidth = 700
  const onClose = await show()
  // The list first; its arrows only move.
  expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull()
  const newest = screen.getByRole('button', { name: /Changed by another/ })
  expect(newest).toHaveFocus()
  fireEvent.keyDown(newest, { key: 'ArrowDown' })
  expect(newest).toBeInTheDocument()
  fireEvent.click(document.activeElement as Element)
  expect(await screen.findByText('new in 2')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /^Now/ })).toBeNull()
  const cross = { name: 'Close the version history' }
  expect(screen.getByRole('button', cross)).toBeInTheDocument()

  const back = screen.getByRole('button', { name: 'All versions' })
  expect(back).toHaveFocus()
  fireEvent.click(back)
  const chosen = screen.getByRole('button', { name: /taken out/ })
  expect(chosen).toHaveFocus()
  // Escape: one step at a time.
  fireEvent.click(chosen)
  fireEvent.keyDown(document.body, { key: 'Escape' })
  expect(onClose).not.toHaveBeenCalled()
  fireEvent.keyDown(document.body, { key: 'Escape' })
  expect(onClose).toHaveBeenCalled()
  window.innerWidth = width
})
