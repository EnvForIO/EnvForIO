import { beforeEach, expect, it, vi } from 'vitest'
import { commands } from '@/lib/tauri-bindings'
import type { NoteEditorProps } from '@/components/note-editor'
import { goBack, goForward, startHistory } from '@/lib/history/history'
import { quietWhileComposing } from '@/lib/keys'
import { useUIStore } from '@/store/ui-store'
import { act, fireEvent, render, screen, waitFor } from '@/test/test-utils'
import { followMove } from '../useTreeActions'
import { NoteRow } from './NoteRow'

const ok = <T,>(data: T) => ({ status: 'ok' as const, data })
const all = ['a.md', 'b.md', 'c.md', 'd.md', 'new.md']

vi.mock('@/lib/tauri-bindings', () => ({
  unwrapResult: (r: { status: string; data: unknown; error: unknown }) => {
    if (r.status === 'ok') return r.data
    throw r.error
  },
  commands: {
    listNotes: vi.fn(),
    openNote: vi.fn(),
    editNote: vi.fn(),
    getNoteStatus: vi.fn(),
    listLinkingNotes: vi.fn(),
    followNoteLink: vi.fn(),
    getJob: vi.fn(),
    listJobMentions: vi.fn(),
  },
}))

quietWhileComposing() // as every window does, see main.tsx

/** The real one is tested on its own: a text, and buttons for its links. */
vi.mock('@/components/note-editor', async () => {
  const { useEffect, useRef } = await import('react')
  return {
    NotePeek: ({ text }: { text: string }) => <p>{text}</p>,
    NoteEditor: (props: NoteEditorProps) => {
      const field = useRef<HTMLTextAreaElement>(null)
      const { onReady, noteKey } = props
      useEffect(() => {
        onReady?.({
          keepInSight: change => change(),
          focus: () => field.current?.focus(),
        })
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [])
      return (
        <div data-editor={noteKey}>
          <textarea
            ref={field}
            aria-label="text"
            defaultValue={props.initialText}
            onChange={e => props.onChange(e.target.value)}
          />
          {['a', 'b', 'c', 'd', 'run:1'].map(target => (
            <button
              key={target}
              onClick={e => props.openLink(target, { inPlace: e.ctrlKey })}
            >
              to {target}
            </button>
          ))}
        </div>
      )
    },
  }
})

const focused = () => document.activeElement as HTMLElement
const ui = () => useUIStore.getState()
const row = () => ui().noteRow.items.map(item => item.id)
const block = (name: string) => screen.getByRole('region', { name })
const link = async (from: string, to: string, init = {}) => {
  const button = await waitFor(() => {
    const found = [...block(from).querySelectorAll('button')].find(
      button => button.textContent === `to ${to}`
    )
    if (!found) throw new Error(`no link to ${to}`)
    return found
  })
  await act(async () => fireEvent.click(button, init))
}

const sessions = new Map<string, number>() // by path

beforeEach(async () => {
  vi.clearAllMocks()
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get: () => 1000,
  })
  vi.mocked(commands.listNotes).mockResolvedValue({ folders: [], notes: all })
  vi.mocked(commands.listLinkingNotes).mockResolvedValue(ok([]))
  vi.mocked(commands.listJobMentions).mockResolvedValue(ok([]))
  vi.mocked(commands.editNote).mockResolvedValue(ok(null))
  sessions.clear()
  vi.mocked(commands.openNote).mockImplementation(async path => {
    const session = sessions.get(path) ?? sessions.size + 1
    sessions.set(path, session)
    return ok({ session, path, text: `text of ${path}` })
  })
  vi.mocked(commands.getNoteStatus).mockImplementation(async session =>
    ok({
      path: [...sessions].find(([, id]) => id === session)?.[0] ?? '',
      saving: 'Saved',
      isOutdated: false,
      problem: null,
      otherVersion: null,
    })
  )
  vi.mocked(commands.followNoteLink).mockImplementation(async (_, target) =>
    ok(
      target.startsWith('run:')
        ? { type: 'Run', id: 1 }
        : { type: 'Note', path: `${target}.md` }
    )
  )
  ui().openNote('a.md')
})

it('opens beside, replaces what is after a note, and opens in place', async () => {
  render(<NoteRow />)
  await link('a', 'b')
  await link('b', 'c')
  expect(row()).toEqual(['a.md', 'b.md', 'c.md'])
  await link('a', 'd')
  expect(row()).toEqual(['a.md', 'd.md'])
  await link('d', 'c', { ctrlKey: true })
  expect(row()).toEqual(['a.md', 'c.md'])
  // Open already: only gone to.
  await link('c', 'a')
  expect(row()).toEqual(['a.md', 'c.md'])
  expect(ui()).toMatchObject({ notePath: 'a.md', noteFound: 'note:a.md' })
})

it('sends what is typed in each to its own note', async () => {
  render(<NoteRow />)
  await link('a', 'b')
  for (const name of ['a', 'b']) {
    const field = await waitFor(() => {
      const found = block(name).querySelector('textarea[aria-label=text]')
      if (!found) throw new Error('not there')
      return found
    })
    fireEvent.change(field, { target: { value: `${name} typed` } })
  }
  await waitFor(() => expect(commands.editNote).toHaveBeenCalledTimes(2))
  expect(vi.mocked(commands.editNote).mock.calls).toEqual([
    [sessions.get('a.md'), 'a typed'],
    [sessions.get('b.md'), 'b typed'],
  ])
})

it('goes back and forward through the row', async () => {
  const stop = startHistory()
  render(<NoteRow />)
  await link('a', 'b')
  await link('b', 'c')
  await link('a', 'd')
  await act(() => goBack())
  expect(row()).toEqual(['a.md', 'b.md', 'c.md'])
  await act(() => goBack())
  expect(row()).toEqual(['a.md', 'b.md'])
  // Using another one is no step.
  await act(async () => ui().goInRow(0))
  await act(() => goForward())
  expect(row()).toEqual(['a.md', 'b.md', 'c.md'])
  stop()
})

it('keeps the editor of a note that is renamed, or becomes a strip', async () => {
  render(<NoteRow />)
  await link('a', 'b')
  const editor = await waitFor(() => {
    const found = block('b').querySelector('[data-editor]')
    if (!found) throw new Error('not there')
    return found
  })
  await link('b', 'c')
  await link('c', 'd')
  await act(async () => followMove('b.md', 'new.md'))
  expect(row()).toEqual(['a.md', 'new.md', 'c.md', 'd.md'])
  expect(block('new').querySelector('[data-editor]')).toBe(editor)
})

it('closes the last one with Escape, but not while something else wants it', async () => {
  render(<NoteRow />)
  await link('a', 'b')
  await link('b', 'c')
  const press = (init = {}, on: Element = document.body) =>
    act(async () => fireEvent.keyDown(on, { key: 'Escape', ...init }))

  // An input method; the second as WebKit tells it. Also within the editor.
  const editor = block('c').appendChild(document.createElement('div'))
  editor.className = 'cm-editor'
  for (const on of [document.body, editor]) {
    await press({ isComposing: true }, on)
    await press({ keyCode: 229 }, on)
  }
  const menu = document.body.appendChild(document.createElement('div'))
  menu.setAttribute('role', 'menu')
  await press()
  menu.remove()
  expect(row()).toHaveLength(3)

  await press()
  expect(row()).toEqual(['a.md', 'b.md'])
  await press()
  await press()
  expect(row()).toEqual(['a.md']) // the only one stays
})

it('goes from one to the next with Ctrl+Alt and an arrow', async () => {
  render(<NoteRow />)
  await link('a', 'b')
  const press = (key: string) =>
    act(async () =>
      fireEvent.keyDown(document.body, { key, ctrlKey: true, altKey: true })
    )
  await waitFor(() => expect(block('b')).toContainElement(focused()))
  await press('ArrowLeft')
  expect(ui().notePath).toBe('a.md')
  expect(block('a')).toContainElement(focused())
  await press('ArrowRight')
  expect(ui().notePath).toBe('b.md')
})

it('shows a run beside the note, with its code but not what the commit says', async () => {
  vi.mocked(commands.getJob).mockResolvedValue(
    ok({
      id: 1,
      target: { type: 'Local' },
      pid: 1,
      name: 'train.py',
      gpus: [0],
      startedAt: 1_760_000_000_000,
      lastSeenAt: 1_760_003_600_000,
      endedAt: 1_760_003_600_000,
      date: '2026-10-09',
      aim: 'Edge weight 0.4',
      result: '54 HU',
      outcome: 'Worked',
      link: '',
      idea: null,
      suggestedIdea: null,
      short: null,
      code: {
        folder: '/w',
        commit: 'a41f9c2d11',
        branch: 'main',
        changed: 2,
        readAt: 1_760_000_000_000,
      },
      commitBefore: null,
    } as never)
  )
  render(<NoteRow />)
  await link('a', 'run:1')
  const card = await screen.findByRole('region', { name: 'Edge weight 0.4' })
  expect(card).toHaveTextContent('a41f9c2 on main, 2 files changed')
  expect(card).toHaveTextContent('54 HU')
  expect(ui().notePath).toBe('a.md') // the note it was opened from
})
