import { beforeEach, expect, it, vi } from 'vitest'
import { commands, type NotesState } from '@/lib/tauri-bindings'
import { useNotesStore } from '@/store/notes-store'
import { act, fireEvent, render, screen } from '@/test/test-utils'
import { NotesPage } from './NotesPage'

vi.mock('@/lib/tauri-bindings', () => ({
  unwrapResult: (result: { data: unknown }) => result.data,
  commands: {
    getNotesState: vi.fn(),
    listNotes: vi.fn(),
    listNoteTags: vi.fn(),
    searchNotes: vi.fn(),
    setNotesPageOpen: vi.fn().mockResolvedValue(null),
    setOpenNotes: vi.fn().mockResolvedValue(null),
  },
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

beforeEach(() => {
  useNotesStore.getState().forget()
  useNotesStore.setState({ listOpen: null })
  vi.mocked(commands.getNotesState).mockResolvedValue(state)
  vi.mocked(commands.listNotes).mockResolvedValue({ folders: [], notes: [] })
  vi.mocked(commands.listNoteTags).mockResolvedValue([
    { name: 'method', count: 3 },
    { name: 'method/loss', count: 1 },
  ])
  vi.mocked(commands.searchNotes).mockResolvedValue({
    hits: [{ path: 'A.md', name: [{ text: 'A', hit: false }], line: [] }],
    total: 1,
  })
})

it('lists all tags for a # alone, and the notes of the one picked', async () => {
  render(<NotesPage />)
  const search = await screen.findByRole('textbox', { name: 'Search notes' })
  fireEvent.change(search, { target: { value: '#' } })
  fireEvent.click(await screen.findByRole('button', { name: '#method 3' }))
  expect(search).toHaveValue('#method')
  expect(await screen.findByRole('button', { name: 'A' })).toBeInTheDocument()
  expect(commands.searchNotes).toHaveBeenLastCalledWith('#method')
})

it('brings the list in sight when a tag is clicked in a note', async () => {
  render(<NotesPage />)
  const search = await screen.findByRole('textbox', { name: 'Search notes' })
  act(() =>
    useNotesStore.setState({ listOpen: { isOpen: false, isOver: true } })
  )
  act(() => useNotesStore.getState().showTag('method/loss'))
  expect(search).toHaveValue('#method/loss')
  expect(useNotesStore.getState().listOpen?.isOpen).toBe(true)
})
