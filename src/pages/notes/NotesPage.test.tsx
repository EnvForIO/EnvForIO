import { beforeEach, expect, it, vi } from 'vitest'
import { commands } from '@/lib/tauri-bindings'
import type { NotesNotice, NotesState, NoteStatus } from '@/lib/tauri-bindings'
import { useNotesStore } from '@/store/notes-store'
import { useUIStore } from '@/store/ui-store'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@/test/test-utils'
import type { NoteEditorProps } from '@/components/note-editor'
import { NotesPage } from './NotesPage'
import { followMove } from './useTreeActions'

const ok = <T,>(data: T) => ({ status: 'ok' as const, data })

vi.mock('@/lib/tauri-bindings', () => ({
  unwrapResult: (r: { status: string; data: unknown; error: unknown }) => {
    if (r.status === 'ok') return r.data
    throw r.error
  },
  commands: {
    getNotesState: vi.fn(),
    listNotes: vi.fn(),
    openNote: vi.fn(),
    editNote: vi.fn(),
    getNoteStatus: vi.fn(),
    listLinkingNotes: vi.fn(),
    setNotesPageOpen: vi.fn().mockResolvedValue(null),
    setOpenNotes: vi.fn().mockResolvedValue(null),
    renameNote: vi.fn(),
    deleteNote: vi.fn(),
    countNoteFolder: vi.fn(),
    dismissNoteNotices: vi.fn().mockResolvedValue(null),
    listNoteVersions: vi.fn(),
  },
}))

// The real one is tested on its own.
vi.mock('@/components/note-editor', () => ({
  MarkedNote: () => <p>the note as it is now</p>,
  NoteEditor: ({
    noteKey,
    initialText,
    outside,
    onChange,
  }: NoteEditorProps) => (
    <textarea
      key={noteKey}
      aria-label="text"
      data-outside={JSON.stringify(outside)}
      defaultValue={initialText}
      onChange={e => onChange(e.target.value)}
    />
  ),
}))

const state: NotesState = {
  folder: { path: 'C:\\Notes', name: 'Notes' },
  problem: null,
  reading: false,
  lastNote: null,
  openNotes: [],
  recent: [],
  notices: [],
}
const status: NoteStatus = {
  path: 'a/x.md',
  saving: 'Saved',
  isOutdated: false,
  problem: null,
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(commands.getNotesState).mockResolvedValue(state)
  vi.mocked(commands.setNotesPageOpen).mockResolvedValue(undefined)
  vi.mocked(commands.listLinkingNotes).mockResolvedValue({
    status: 'ok',
    data: [],
  })
  vi.mocked(commands.listNotes).mockResolvedValue({
    folders: ['a'],
    notes: ['a/x.md', 'b.md'],
  })
  vi.mocked(commands.openNote).mockImplementation(async path =>
    ok({ session: 1, path, text: `text of ${path}` })
  )
  vi.mocked(commands.getNoteStatus).mockResolvedValue(ok(status))
  useNotesStore.getState().forget()
  useUIStore.setState({ page: 'notes' })
  useUIStore.getState().setNotePath(null)
})

it('offers a folder on the first visit', async () => {
  vi.mocked(commands.getNotesState).mockResolvedValue({
    ...state,
    folder: null,
  })
  render(<NotesPage />)
  expect(await screen.findByText('Open a folder')).toBeInTheDocument()
  expect(screen.queryByRole('tree')).not.toBeInTheDocument()
})

it('sends what is typed in order, without piling up', async () => {
  let answer: () => void = () => undefined
  vi.mocked(commands.editNote).mockImplementation(
    () => new Promise(done => (answer = () => done(ok(null))))
  )
  useUIStore.getState().setNotePath('a/x.md')
  render(<NotesPage />)
  const text = await screen.findByLabelText('text')
  for (const value of ['1', '12', '123'])
    fireEvent.change(text, { target: { value } })
  answer()
  await waitFor(() => expect(commands.editNote).toHaveBeenCalledTimes(2))
  answer()
  expect(vi.mocked(commands.editNote).mock.calls).toEqual([
    [1, '1'],
    [1, '123'],
  ])
})

it('goes along when the text went to a note of its own', async () => {
  vi.mocked(commands.getNoteStatus).mockResolvedValue(
    ok({ ...status, path: 'a/x (yours).md', otherVersion: 'a/x.md' })
  )
  useUIStore.getState().setNotePath('a/x.md')
  render(<NotesPage />)
  const text = await screen.findByLabelText('text')
  expect(await screen.findByDisplayValue('x (yours)')).toBeInTheDocument()
  // The same editor, so the cursor and what is being typed stay.
  expect(screen.getByLabelText('text')).toBe(text)
})

it('walks, renames and deletes from the keyboard', async () => {
  vi.mocked(commands.renameNote).mockResolvedValue(
    ok({ path: 'a/new.md', relinked: 0, notRelinked: [] })
  )
  vi.mocked(commands.countNoteFolder).mockResolvedValue(
    ok({ notes: 1, others: 2 })
  )
  render(<NotesPage />)
  await screen.findByText('b')
  const tree = screen.getByRole('tree')
  const press = (...keys: string[]) =>
    keys.forEach(key => fireEvent.keyDown(tree, { key }))

  press('ArrowDown', 'ArrowRight', 'ArrowRight', 'F2')
  const field = await screen.findByLabelText('Name')
  fireEvent.change(field, { target: { value: 'new' } })
  fireEvent.blur(field)
  await waitFor(() =>
    expect(commands.renameNote).toHaveBeenCalledWith('a/x.md', 'new')
  )

  // A folder is asked about first, with the files that are not shown.
  press('Home', 'Delete')
  expect(await screen.findByText(/2 other files/)).toBeInTheDocument()
  expect(commands.deleteNote).not.toHaveBeenCalled()
})

it('says in words why a text is not saved', async () => {
  vi.mocked(commands.getNoteStatus).mockResolvedValue(
    ok({
      ...status,
      saving: 'Failed',
      problem: {
        type: 'Refused',
        said: { key: 'error.notes.unreachable', values: {}, words: {} },
      },
    })
  )
  useUIStore.getState().setNotePath('a/x.md')
  render(<NotesPage />)
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Not saved yet: The notes folder cannot be reached.'
  )
})

it('says what happened to files, until it is dismissed', async () => {
  const notices: NotesNotice[] = [
    { type: 'YourVersion', path: 'b.md', copy: 'b (your version).md' },
    { type: 'OtherVersion', path: 'a/x (other version).md' },
    { type: 'NotRelinked', name: 'New', notes: ['b.md'] },
  ]
  vi.mocked(commands.getNotesState).mockResolvedValue({ ...state, notices })
  render(<NotesPage />)
  expect(await screen.findByText('x (other version)')).toBeInTheDocument()
  expect(screen.getByText('b (your version)')).toBeInTheDocument()
  expect(screen.getByText(/renaming to "New"/)).toBeInTheDocument()
  fireEvent.click(screen.getByLabelText('Dismiss'))
  // Only what was read: another may have come meanwhile.
  expect(commands.dismissNoteNotices).toHaveBeenCalledWith(notices)
})

it('follows a change made elsewhere in the same editor', async () => {
  // Rust merged what VS Code wrote: the first session has not all of it.
  vi.mocked(commands.openNote).mockImplementationOnce(async path =>
    ok({ session: 11, path, text: 'here' })
  )
  vi.mocked(commands.openNote).mockImplementation(async path =>
    ok({ session: 12, path, text: 'here\nthere' })
  )
  vi.mocked(commands.getNoteStatus).mockImplementation(async session =>
    ok({ ...status, path: 'c.md', isOutdated: session === 11 })
  )
  useUIStore.getState().setNotePath('c.md')
  render(<NotesPage />)
  const text = await screen.findByLabelText('text')
  await waitFor(() =>
    expect(JSON.parse(text.dataset['outside'] ?? 'null')).toEqual({
      id: 12,
      from: 'here',
      text: 'here\nthere',
    })
  )
  expect(screen.getByLabelText('text')).toBe(text)
})

it('shows a name once when the text begins with it, and still renames it', async () => {
  vi.mocked(commands.openNote).mockImplementation(async path =>
    ok({ session: 21, path, text: '# x\n\ntext' })
  )
  vi.mocked(commands.renameNote).mockResolvedValue(
    ok({ path: 'a/new.md', relinked: 0, notRelinked: [] })
  )
  useUIStore.getState().setNotePath('a/x.md')
  render(<NotesPage />)
  const text = await screen.findByLabelText('text')
  expect(screen.queryByLabelText('Name')).not.toBeInTheDocument()

  fireEvent.keyDown(text, { key: 'F2' })
  const name = await screen.findByLabelText('Name')
  expect(name).toHaveFocus()
  fireEvent.blur(name)
  expect(screen.queryByLabelText('Name')).not.toBeInTheDocument()

  fireEvent.keyDown(text, { key: 'F2' })
  const again = await screen.findByLabelText('Name')
  fireEvent.change(again, { target: { value: 'new' } })
  fireEvent.blur(again)
  await waitFor(() =>
    expect(commands.renameNote).toHaveBeenCalledWith('a/x.md', 'new')
  )
})

it('ends an old search when a note is opened another way', () => {
  const { setSearch } = useNotesStore.getState()
  setSearch('budget')
  useUIStore.getState().showNote('b.md') // one of the results
  expect(useNotesStore.getState().search).toBe('budget')
  useUIStore.getState().openNote('a/x.md')
  expect(useNotesStore.getState().search).toBe('')
})

/** Opens the versions of the note in use, over the notes. */
async function openHistory() {
  vi.mocked(commands.editNote).mockResolvedValue(ok(null))
  vi.mocked(commands.listNoteVersions).mockResolvedValue(
    ok({
      versions: [],
      now: {} as never,
      sameAsNow: null,
      problem: null,
      isOn: true,
    })
  )
  useUIStore.getState().setNotePath('a/x.md')
  render(<NotesPage />)
  const text = await screen.findByLabelText('text')
  act(() => useNotesStore.getState().setHistoryOf('a/x.md'))
  const list = await screen.findByRole('complementary', {
    name: 'Version history',
  })
  return { text, list }
}
const history = () =>
  screen.queryByRole('complementary', { name: 'Version history' })

it('shows the versions over all notes, which stay as they are', async () => {
  const { text, list } = await openHistory()
  fireEvent.change(text, { target: { value: 'typed, not saved' } })
  expect(text.closest('[inert]')).not.toBeNull()
  expect(list.closest('[inert]')).toBeNull()
  // The keys of the row do not reach it: Escape closes the versions only.
  act(() => {
    useUIStore
      .getState()
      .openBeside({ kind: 'note', id: 'b.md' }, { kind: 'note', id: 'a/x.md' })
  })
  fireEvent.keyDown(document.body, { key: 'Escape' })
  expect(history()).toBeNull()
  expect(screen.getByLabelText('text')).toBe(text)
  expect(text).toHaveValue('typed, not saved')
  expect(text.closest('[inert]')).toBeNull()
})

it('keeps the versions of a note that is renamed, and not of another', async () => {
  const { list } = await openHistory()
  act(() => followMove('a/x.md', 'a/new.md'))
  expect(history()).toBe(list)
  await waitFor(() =>
    expect(commands.listNoteVersions).toHaveBeenLastCalledWith(
      'a/new.md',
      expect.anything()
    )
  )
  act(() => useUIStore.getState().openNote('b.md')) // in the tree, or Alt+Left
  expect(history()).toBeNull()
  // Back at the first one it is the note again, not its versions.
  act(() => useUIStore.getState().openNote('a/new.md'))
  expect(history()).toBeNull()
})

it('lets go of the versions with the page', async () => {
  await openHistory()
  cleanup()
  expect(useNotesStore.getState().historyOf).toBeNull()
})
