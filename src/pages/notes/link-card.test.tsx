/** The card on a link only looks: it opens, makes and keeps nothing. */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { MarkdownNotes } from '@/components/MarkdownNotes'
import type * as Bindings from '@/lib/tauri-bindings'
import { commands, type LinkTarget } from '@/lib/tauri-bindings'
import { useJobStore } from '@/store/job-store'
import { useUIStore } from '@/store/ui-store'
import { findNoteEditor } from '@/test/note-editor'
import { act, fireEvent, render, screen } from '@/test/test-utils'

const { follow, peek, run } = vi.hoisted(() => ({
  follow: vi.fn(),
  peek: vi.fn(),
  run: {
    id: 7,
    target: { kind: 'ssh', host: 'lab' },
    name: 'train.py',
    startedAt: 0,
    lastSeenAt: 3_600_000,
    endedAt: 3_600_000,
    aim: 'EMA teacher',
    result: 'DSC 72.9',
    outcome: 'Worked',
    idea: { id: 1, title: 'Small organs' },
    code: {
      folder: '/home/me/seg',
      commit: '9f3c2ab41d0e7c5582aa0b1c2d3e4f5061728394',
      branch: 'main',
      changed: 3,
      readAt: 0,
    },
  },
}))
vi.mock('@/lib/tauri-bindings', async original => {
  const real = await original<typeof Bindings>()
  const refuse = vi.fn().mockRejectedValue(new Error('not to be called'))
  return {
    ...real,
    commands: {
      followNoteLink: follow,
      peekNote: peek,
      createNote: refuse,
      openNote: refuse,
      keepZoteroItem: refuse,
      getJob: vi.fn().mockResolvedValue({ status: 'ok', data: run }),
      getZoteroItem: vi.fn().mockResolvedValue({
        status: 'ok',
        data: {
          item: {
            title: 'Deep nets',
            authors: ['Ann A', 'Bo B', 'Cy C', 'Di D', 'Ed E'],
            venue: 'ICML',
            year: 2024,
          },
          paper: null,
        },
      }),
    },
  }
})

const leadsTo = (target: LinkTarget) =>
  follow.mockResolvedValue({ status: 'ok', data: target })
/** In steps: React draws what happened at the end of each. */
const wait = async (ms: number) => {
  for (let left = ms; left > 0; left -= 25)
    await act(() => vi.advanceTimersByTimeAsync(25))
}
const link = () => document.querySelector('.note-link') as HTMLElement
const card = () => document.querySelector('.max-h-70')

async function show(text = 'see [[Method]] there') {
  render(<MarkdownNotes saved={text} onSave={vi.fn()} placeholder="" />)
  const view = await findNoteEditor()
  // It goes on where the last test left it, maybe with the cursor in a link.
  act(() => view.contentDOM.blur())
  // From here on time stands still but for `wait`: on a busy computer a slow
  // step would let the card come too early, or not in time.
  vi.useFakeTimers()
  await wait(25)
  return view
}

// Loading it can take longer than anything here waits.
beforeAll(async () => {
  await import('@/components/note-editor/Peek')
}, 30_000)
afterEach(() => void vi.useRealTimers())

beforeEach(() => {
  follow.mockReset()
  peek.mockReset().mockResolvedValue({
    status: 'ok',
    data: {
      text: '<b>bold</b> and $x^2$',
      heading: 'Loss',
      changedOn: '2026-12-01',
    },
  })
})

it('shows the beginning of a note, with HTML as text', async () => {
  leadsTo({ type: 'Note', path: 'Reading/Method.md' })
  await show('see [[Method#Loss]]')
  fireEvent.pointerOver(link())
  await wait(300)
  expect(card()).toBeNull()
  await wait(400)
  expect(peek).toHaveBeenCalledWith('Reading/Method.md', 'Loss')
  expect(card()).toHaveTextContent(/^LossIn Method, Dec 1/)
  await vi.waitFor(() => expect(card()).toHaveTextContent('<b>bold</b>'))
  expect(card()?.querySelector('b')).toBeNull()
  expect(card()?.querySelector('.katex')).not.toBeNull()
  fireEvent.pointerOver(document.querySelector('.cm-line') as Element)
  await wait(250)
  expect(card()).toBeNull()
})

it('says that a heading is not there any more', async () => {
  leadsTo({ type: 'Note', path: 'Reading/Method.md' })
  peek.mockResolvedValue({
    status: 'ok',
    data: { text: 'The top', heading: null, changedOn: null },
  })
  await show('see [[Method#Gone]]')
  fireEvent.pointerOver(link())
  await wait(700)
  expect(card()).toHaveTextContent('MethodNo section “Gone” any more')
})

it('makes no note that is missing, and keeps nothing from Zotero', async () => {
  leadsTo({ type: 'Missing', path: 'Method.md' })
  await show()
  fireEvent.pointerOver(link())
  await wait(500)
  expect(card()).toHaveTextContent('No note with this name')
  fireEvent.keyDown(link(), { key: 'Escape' })
  expect(card()).toBeNull()
  expect(commands.createNote).not.toHaveBeenCalled()
})

it('shows a Zotero item without keeping it', async () => {
  leadsTo({ type: 'ZoteroItem', key: 'ABCD2345' })
  await show()
  fireEvent.pointerOver(link())
  await wait(500)
  expect(card()).toHaveTextContent(
    'Deep netsAnn A, Bo B, Cy C and 2 more, ICML, 2024'
  )
  expect(commands.keepZoteroItem).not.toHaveBeenCalled()
})

it('shows what a run showed, and a click goes to that run', async () => {
  leadsTo({ type: 'Run', id: 7 })
  await show('we get [[run:20261227-091500-000-41|72.9]]')
  fireEvent.pointerOver(link())
  await wait(500)
  expect(card()).toHaveTextContent('EMA teacherWorked: DSC 72.9')
  expect(card()).toHaveTextContent(
    /train.py on lab9f3c2ab on main, 3 files changed, as of .*For Small organs/
  )
  fireEvent.click(link(), { clientX: 9, clientY: 9 }) // not where the next test points
  await wait(25)
  expect(useJobStore.getState()).toMatchObject({ pastOpen: true, openRun: 7 })
  expect(useUIStore.getState().page).toBe('monitor')
})

it('shows nothing for an answer that comes after the pointer has gone', async () => {
  let answer: (value: unknown) => void = () => undefined
  follow.mockReturnValue(new Promise(done => (answer = done)))
  await show()
  fireEvent.pointerOver(link())
  await wait(375)
  expect(card()).toBeEmptyDOMElement() // not drawn while it is empty
  await wait(200)
  expect(card()).toHaveTextContent('Reading')
  fireEvent.pointerOver(document.querySelector('.cm-line') as Element)
  await wait(250)
  await act(() => {
    answer({ status: 'ok', data: { type: 'Gone' } })
    return Promise.resolve()
  })
  expect(card()).toBeNull()
})

it('shows none by pointer while the link is edited, but by key', async () => {
  leadsTo({ type: 'Gone' })
  const view = await show()
  act(() => {
    view.focus()
    view.dispatch({ selection: { anchor: 8 } })
  })
  await wait(20)
  fireEvent.pointerOver(link())
  await wait(500)
  expect(card()).toBeNull()
  fireEvent.keyDown(view.contentDOM, {
    key: ' ',
    code: 'Space',
    ctrlKey: true,
    shiftKey: true,
  })
  await wait(20)
  expect(card()).toHaveTextContent('deleted')
})

it('says a web address in full, and asks nobody', async () => {
  await show('see [this](https://example.org/a/long/path)')
  fireEvent.pointerOver(link())
  await wait(400)
  expect(
    screen.getByText('https://example.org/a/long/path')
  ).toBeInTheDocument()
  expect(follow).not.toHaveBeenCalled()
})
