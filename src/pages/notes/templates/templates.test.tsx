/** "Write a note", the menu and the dialog, with Rust made up. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  fireEvent,
  render as renderIn,
  screen,
  waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { commands, type WrittenNote } from '@/lib/tauri-bindings'
import { notice } from '@/lib/notice'
import { useUIStore } from '@/store/ui-store'
import { TemplateDialog, TemplateMenu, WriteNote } from '.'
import { useTemplateStore } from './template-store'

vi.mock('@/lib/notice', () => ({ notice: vi.fn() }))
vi.mock('@/lib/tauri-bindings', () => ({
  unwrapResult: (result: { data: unknown }) => result.data,
  commands: {
    getNotesState: vi.fn(),
    listNoteTemplates: vi.fn(),
    writeFirstTemplates: vi.fn(),
    listTemplateChoices: vi.fn(),
    draftTemplatedNote: vi.fn(),
    createTemplatedNote: vi.fn(),
    findNoteAbout: vi.fn(),
    writeNoteAbout: vi.fn(),
    addResultToNote: vi.fn(),
    deleteNote: vi.fn(),
  },
}))

const ok = <T,>(data: T) => ({ status: 'ok' as const, data })
const run = { type: 'Run', id: 7 } as const
const written: WrittenNote = {
  path: 'Experiments/Seed 3.md',
  isNew: true,
  template: 'Experiment',
  after: '# Seed 3\n\n',
  hasNews: false,
}
const template = (name: string, isFirst: boolean) => ({
  path: `Templates/${name}.md`,
  name,
  kind: name === 'Experiment' ? ('run' as const) : null,
  noteName: name === 'Group meeting' ? '2026-12-30 Group meeting' : null,
  isFirst,
})
const templates = (isFirst: boolean) => ({
  folder: 'Templates',
  templates: [
    template('Experiment', isFirst),
    template('Group meeting', isFirst),
  ],
})

const render = (element: React.ReactNode) =>
  renderIn(
    <QueryClientProvider client={new QueryClient()}>
      {element}
    </QueryClientProvider>
  )

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(commands.getNotesState).mockResolvedValue({
    folder: { path: '/n', name: 'n' },
  } as never)
  vi.mocked(commands.findNoteAbout).mockResolvedValue(ok(null))
  vi.mocked(commands.writeNoteAbout).mockResolvedValue(ok(written))
  vi.mocked(commands.listNoteTemplates).mockResolvedValue(ok(templates(true)))
  vi.mocked(commands.writeFirstTemplates).mockResolvedValue(
    ok(templates(false))
  )
  vi.mocked(commands.draftTemplatedNote).mockImplementation(async wish =>
    ok({
      folder: 'Experiments',
      path: wish.title ? `Experiments/${wish.title}.md` : null,
      there: wish.title === 'Old' ? 'Experiments/Old.md' : null,
      isIts: false,
      text: '',
    })
  )
  vi.mocked(commands.createTemplatedNote).mockResolvedValue(ok(written))
  useTemplateStore.setState({ asked: null, isMenuOpen: false })
  useUIStore.setState({ page: 'monitor' })
  useUIStore.getState().setNotePath(null)
})

it('writes the note with one click and opens it beside the run', async () => {
  render(<WriteNote about={run} />)
  const button = await screen.findByRole('button', { name: 'Write a note' })
  fireEvent.click(button)
  fireEvent.click(button) // twice in one go is once
  expect(await screen.findByText('Open its note')).toBeInTheDocument()
  expect(commands.writeNoteAbout).toHaveBeenCalledTimes(1)
  const { page, noteRow, noteFocus, noteFound } = useUIStore.getState()
  expect(page).toBe('notes')
  expect(noteRow.items).toEqual([
    { kind: 'run', id: 7 },
    { kind: 'note', id: written.path },
  ])
  expect([noteRow.at, noteFocus, noteFound]).toEqual([
    1,
    { after: '# Seed 3\n\n' },
    null,
  ])
  // Undo takes the note away again.
  vi.mocked(commands.deleteNote).mockResolvedValue(ok(null))
  vi.mocked(notice).mock.calls[0]?.[1]?.action?.onClick()
  await waitFor(() =>
    expect(commands.deleteNote).toHaveBeenCalledWith(written.path)
  )
})

it('offers a changed result for a note that is there', async () => {
  vi.mocked(commands.findNoteAbout).mockResolvedValue(ok(written.path))
  vi.mocked(commands.writeNoteAbout).mockResolvedValue(
    ok({ ...written, isNew: false, after: null, hasNews: true })
  )
  vi.mocked(commands.addResultToNote).mockResolvedValue(ok(written.path))
  render(<WriteNote about={run} />)
  fireEvent.click(await screen.findByText('Open its note'))
  await waitFor(() => expect(notice).toHaveBeenCalledTimes(1))
  expect(commands.addResultToNote).not.toHaveBeenCalled()
  vi.mocked(notice).mock.calls[0]?.[1]?.action?.onClick()
  await waitFor(() =>
    expect(commands.addResultToNote).toHaveBeenCalledWith(run)
  )
})

it('leads to the Notes page without a folder', async () => {
  vi.mocked(commands.getNotesState).mockResolvedValue({ folder: null } as never)
  render(<WriteNote about={run} />)
  fireEvent.click(await screen.findByText('Write a note'))
  await waitFor(() => expect(useUIStore.getState().page).toBe('notes'))
  expect(commands.writeNoteAbout).not.toHaveBeenCalled()
})

it('writes the first templates only with the first note', async () => {
  const user = userEvent.setup()
  render(
    <>
      <TemplateMenu onNew={vi.fn()} />
      <TemplateDialog />
    </>
  )
  await user.click(screen.getByLabelText('New note from a template'))
  await user.click(await screen.findByText('Experiment'))
  const name = await screen.findByLabelText('Name')
  expect(screen.getByRole('button', { name: 'Create note' })).toBeDisabled()
  await user.type(name, 'Old')
  await user.click(await screen.findByRole('button', { name: 'Open note' }))
  expect(commands.writeFirstTemplates).toHaveBeenCalledTimes(1)
  expect(commands.createTemplatedNote).toHaveBeenCalledWith({
    template: 'Templates/Experiment.md',
    title: 'Old',
    about: null,
    folder: '',
  })
})

it('writes none of them when the dialog is left', async () => {
  const user = userEvent.setup()
  render(<TemplateDialog />)
  useTemplateStore.getState().ask('Templates/Group meeting.md')
  expect(await screen.findByLabelText('Name')).toHaveValue(
    '2026-12-30 Group meeting'
  )
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByLabelText('Name')).not.toBeInTheDocument()
  expect(commands.writeFirstTemplates).not.toHaveBeenCalled()
})
