import { beforeEach, expect, it, vi } from 'vitest'
import { save } from '@tauri-apps/plugin-dialog'
import { commands } from '@/lib/tauri-bindings'
import type { Difference, ExportPreview } from '@/lib/tauri-bindings'
import { editorAt } from '@/api/notes'
import { fireEvent, render, screen, waitFor } from '@/test/test-utils'
import { ExportDialog } from '.'

const ok = <T,>(data: T) => ({ status: 'ok' as const, data })

vi.mock('@tauri-apps/plugin-dialog', () => ({ save: vi.fn() }))
vi.mock('@/lib/tauri-bindings', () => ({
  unwrapResult: (r: { status: string; data: unknown; error: unknown }) => {
    if (r.status === 'ok') return r.data
    throw r.error
  },
  commands: {
    startNoteExport: vi.fn(),
    listNoteDiagrams: vi.fn(),
    previewNoteExport: vi.fn(),
    exportNote: vi.fn(),
    openExportedNote: vi.fn(),
  },
}))
const printOf = vi.hoisted(() => vi.fn())
vi.mock('@/components/note-editor/diagrams/print', () => ({ printOf }))
vi.mock('@/api/notes', () => ({
  afterTyping: (run: () => unknown) => run(),
  editorAt: vi.fn(),
}))

const choices = {
  format: 'Latex' as const,
  isWhole: true,
  to: 'C:\\out\\A note',
}
const preview: ExportPreview = {
  folder: 'C:\\out',
  files: [
    { name: 'A note.tex', replaces: true },
    { name: 'A-note.bib', replaces: false },
  ],
  pictures: [],
  differences: [
    {
      kind: 'NoteLinks',
      count: 2,
      words: ['Plan'],
      place: { from: 3, to: 11 },
    },
    { kind: 'RunLinks', count: 1, words: ['72.4'], place: null },
  ],
  needsXelatex: false,
}
const editor = {
  text: () => 'typed',
  put: vi.fn(),
  show: vi.fn(),
  insert: vi.fn(),
  cite: vi.fn(),
  addEquation: vi.fn(),
}
const onClose = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(editorAt).mockReturnValue(editor)
  vi.mocked(commands.startNoteExport).mockResolvedValue(ok(choices))
  vi.mocked(commands.listNoteDiagrams).mockResolvedValue([])
  vi.mocked(commands.previewNoteExport).mockResolvedValue(ok(preview))
  vi.mocked(commands.openExportedNote).mockResolvedValue(ok(null))
})
const show = () => render(<ExportDialog path="A note.md" onClose={onClose} />)
const press = async (name: string | RegExp) =>
  fireEvent.click(await screen.findByRole('button', { name }))

it('says what will be different, and goes there', async () => {
  show()
  await screen.findByText('2 links to other notes become plain text')
  screen.getByText(
    '1 number that leads to its run becomes a plain number: 72.4'
  )
  screen.getByText('A note.tex')
  screen.getByText('A-note.bib')
  screen.getByText('Replaces A note.tex, which is there already.')
  expect(commands.previewNoteExport).toHaveBeenCalledWith(
    'A note.md',
    'typed',
    choices,
    []
  )
  await press(/Show in the note/)
  expect(onClose).toHaveBeenCalled()
  await waitFor(() => expect(editor.show).toHaveBeenCalledWith(3, 11))
  expect(commands.exportNote).not.toHaveBeenCalled()
})

it('exports what was chosen and opens it', async () => {
  vi.mocked(save).mockResolvedValue('D:\\paper\\main.md')
  vi.mocked(commands.exportNote).mockResolvedValue(ok(['D:\\paper\\main.md']))
  show()
  fireEvent.click(
    await screen.findByRole('radio', { name: 'Markdown and .bib' })
  )
  await press('Change')
  await waitFor(() =>
    expect(commands.previewNoteExport).toHaveBeenLastCalledWith(
      'A note.md',
      'typed',
      { format: 'Markdown', isWhole: true, to: 'D:\\paper\\main' },
      []
    )
  )
  await press('Export')
  await screen.findByText('main.md is ready')
  expect(commands.exportNote).toHaveBeenCalledWith(
    'A note.md',
    'typed',
    { format: 'Markdown', isWhole: true, to: 'D:\\paper\\main' },
    []
  )
  await press('Show in folder')
  expect(commands.openExportedNote).toHaveBeenCalledWith(
    'D:\\paper\\main.md',
    true
  )
})

it('draws the diagrams first, and says which stay as they are', async () => {
  const print = { width: 300, height: 200, png: 'aGk=' }
  let finish: () => void = () => undefined
  printOf.mockImplementation((source: string) =>
    source === 'bad'
      ? Promise.resolve(null)
      : new Promise(done => (finish = () => done(print)))
  )
  vi.mocked(commands.listNoteDiagrams).mockResolvedValue(['bad', 'good'])
  vi.mocked(commands.previewNoteExport).mockResolvedValue(
    ok({
      ...preview,
      pictures: ['A-note-diagram-1.png'],
      differences: [{ kind: 'Diagrams', count: 1, words: [], place: null }],
    })
  )
  show()
  await screen.findByText('Drawing the diagrams…')
  await waitFor(() => expect(printOf).toHaveBeenCalledTimes(2))
  expect(commands.previewNoteExport).not.toHaveBeenCalled()
  finish()
  await screen.findByText('1 picture of a diagram')
  screen.getByText('1 diagram cannot be drawn and stays as its code')
  expect(screen.queryByText('Drawing the diagrams…')).toBeNull()
  // The picture itself goes only where it is written.
  expect(commands.previewNoteExport).toHaveBeenCalledWith(
    'A note.md',
    'typed',
    choices,
    [{ source: 'good', ...print, png: null }]
  )
  vi.mocked(commands.exportNote).mockResolvedValue(
    ok(['C:\\out\\A note.tex', 'C:\\out\\A-note-diagram-1.png'])
  )
  await press('Export')
  await screen.findByText('A note.tex is ready')
  screen.getByText('1 picture of a diagram')
  expect(commands.exportNote).toHaveBeenCalledWith(
    'A note.md',
    'typed',
    choices,
    [{ source: 'good', ...print }]
  )
  expect(printOf).toHaveBeenCalledTimes(2) // not drawn again
})

it('draws anew what was written since', async () => {
  printOf.mockResolvedValue({ width: 3, height: 2, png: 'aGk=' })
  vi.mocked(commands.listNoteDiagrams).mockImplementation(text =>
    Promise.resolve([text])
  )
  vi.mocked(commands.exportNote).mockResolvedValue(ok(['C:\\out\\A.tex']))
  show()
  await screen.findByText('A note.tex')
  vi.mocked(editorAt).mockReturnValue({ ...editor, text: () => 'typed on' })
  await press('Export')
  await screen.findByText('A.tex is ready')
  expect(commands.exportNote).toHaveBeenCalledWith(
    'A note.md',
    'typed on',
    choices,
    [expect.objectContaining({ source: 'typed on' })]
  )
})

it('offers another name for a read-only file, too', async () => {
  vi.mocked(commands.exportNote).mockResolvedValue({
    status: 'error',
    error: {
      type: 'Refused',
      said: {
        key: 'error.noteExport.readOnly',
        values: { file: 'A note.tex' },
        words: {},
      },
    },
  })
  show()
  await screen.findByText('A note.tex')
  await press('Export')
  await screen.findByText(/"A note.tex" is read-only/)
  screen.getByRole('button', { name: 'Save as “A note 2”' })
})

it('offers another name for a file that is open elsewhere', async () => {
  vi.mocked(commands.exportNote).mockResolvedValueOnce({
    status: 'error',
    error: {
      type: 'Refused',
      said: {
        key: 'error.noteExport.inUse',
        values: { file: 'A note.tex' },
        words: {},
      },
    },
  })
  vi.mocked(commands.exportNote).mockResolvedValueOnce(
    ok(['C:\\out\\A note 2.tex'])
  )
  show()
  await screen.findByText('A note.tex')
  await press('Export')
  await screen.findByText(/"A note.tex" is open in another program/)
  await press('Save as “A note 2”')
  await screen.findByText('A note 2.tex is ready')
  expect(commands.exportNote).toHaveBeenLastCalledWith(
    'A note.md',
    'typed',
    {
      ...choices,
      to: 'C:\\out\\A note 2',
    },
    []
  )
})

it('says that the properties at the top are left out', async () => {
  const difference = { kind: 'Properties', count: 3, words: [], place: null }
  vi.mocked(commands.previewNoteExport).mockResolvedValue(
    ok({ ...preview, differences: [difference as Difference] })
  )
  show()
  await screen.findByText('The properties at the top (3 lines) are left out')
  expect(screen.queryByText(/Nothing is lost/)).toBeNull()
})
