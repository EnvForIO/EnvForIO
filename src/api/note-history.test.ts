import { beforeEach, expect, it, vi } from 'vitest'
import { commands } from '@/lib/tauri-bindings'
import { restoreText, takeBack } from './note-history'
import { editorAt } from './notes'

const ok = <T>(data: T) => ({ status: 'ok' as const, data })

vi.mock('@/lib/tauri-bindings', () => ({
  unwrapResult: (r: { status: string; data: unknown; error: unknown }) => {
    if (r.status === 'ok') return r.data
    throw r.error
  },
  commands: {
    openNote: vi.fn(),
    keepNoteVersion: vi.fn(),
    putNoteText: vi.fn(),
    findVersionedNote: vi.fn(),
  },
}))
vi.mock('./notes', () => ({
  afterTyping: (run: () => unknown) => run(),
  editorAt: vi.fn(),
}))

/** An editor that only holds a text. */
function editor(text: string) {
  const it = {
    now: text,
    text: () => it.now,
    show: vi.fn(),
    insert: vi.fn(),
    cite: vi.fn(),
    addEquation: vi.fn(),
    put: vi.fn((next: string) => {
      it.now = next
      return true
    }),
  }
  return it
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(editorAt).mockReturnValue(undefined)
  vi.mocked(commands.keepNoteVersion).mockResolvedValue(ok(7))
  vi.mocked(commands.putNoteText).mockResolvedValue(ok('a.md'))
  vi.mocked(commands.findVersionedNote).mockResolvedValue(ok('b.md'))
})

it('keeps the text of now before it puts the old one in', async () => {
  const note = editor('typed, not saved')
  vi.mocked(editorAt).mockReturnValue(note)
  vi.mocked(commands.keepNoteVersion).mockImplementation(async () => {
    expect(note.now).toBe('typed, not saved')
    return ok(7)
  })
  const restored = await restoreText('a.md', 'old')
  expect(commands.keepNoteVersion).toHaveBeenCalledWith(
    'a.md',
    'typed, not saved'
  )
  expect(note.now).toBe('old')

  // Undo, while the note has another name.
  if (!restored) throw new Error('nothing restored')
  await takeBack(restored)
  expect(editorAt).toHaveBeenLastCalledWith('b.md')
  expect(note.now).toBe('typed, not saved')
  expect(commands.keepNoteVersion).toHaveBeenCalledTimes(1)
})

it('changes nothing when the text of now cannot be kept', async () => {
  const note = editor('now')
  vi.mocked(editorAt).mockReturnValue(note)
  const error = { type: 'Invalid' as const, message: 'the disk is full' }
  vi.mocked(commands.keepNoteVersion).mockResolvedValue({
    status: 'error',
    error,
  })
  await expect(restoreText('a.md', 'old')).rejects.toEqual(error)
  expect(note.put).not.toHaveBeenCalled()
})

it('keeps again what came in while it was keeping', async () => {
  const note = editor('now')
  vi.mocked(editorAt).mockReturnValue(note)
  vi.mocked(commands.keepNoteVersion).mockImplementationOnce(async () => {
    note.now = 'now, and from VS Code'
    return ok(7)
  })
  const restored = await restoreText('a.md', 'old')
  expect(commands.keepNoteVersion).toHaveBeenLastCalledWith(
    'a.md',
    'now, and from VS Code'
  )
  expect(restored?.before).toBe('now, and from VS Code')
})

it('keeps what was typed after a restore when that is undone', async () => {
  const note = editor('now')
  vi.mocked(editorAt).mockReturnValue(note)
  const restored = await restoreText('a.md', 'old')
  note.now = 'old, typed on'
  if (restored) await takeBack(restored)
  expect(commands.keepNoteVersion).toHaveBeenLastCalledWith(
    'b.md',
    'old, typed on'
  )
  expect(note.now).toBe('now')
})

it('works through Rust when the note is not in an editor', async () => {
  vi.mocked(commands.openNote).mockResolvedValue(
    ok({ session: 1, path: 'a.md', text: 'now' })
  )
  const restored = await restoreText('a.md', 'old')
  expect(commands.putNoteText).toHaveBeenLastCalledWith(7, 'old', 'now')
  if (restored) await takeBack(restored)
  expect(commands.putNoteText).toHaveBeenLastCalledWith(7, 'now', 'old')
  // Nothing to do when it is the same text.
  expect(await restoreText('a.md', 'now')).toBeNull()
})
