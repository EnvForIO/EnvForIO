/**
 * Another program writes to the notes that are open while they are typed in,
 * at random moments. The editor is the real one, the other side `fake-notes`.
 */
import { EditorView } from '@codemirror/view'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useNotesSync } from '@/api/notes'
import { commands } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import { act, render } from '@/test/test-utils'
import { fakeNotes } from './fake-notes'
import { NoteRow } from './NoteRow'
import '@/components/note-editor/Editor' // else it comes when it wants
import '@/components/note-editor/test-editor'

const events = vi.hoisted(() => new Map<string, Set<() => void>>())
vi.mock('@tauri-apps/api/event', () => ({
  listen: async (name: string, run: () => void) => {
    const runs = events.get(name) ?? new Set()
    events.set(name, runs.add(run))
    return () => runs.delete(run)
  },
}))
vi.mock('@/lib/tauri-bindings', () => ({
  unwrapResult: (r: { data: unknown }) => r.data,
  commands: {
    openNote: vi.fn(),
    editNote: vi.fn(),
    getNoteStatus: vi.fn(),
    listLinkingNotes: vi.fn(),
  },
}))

const START = ['one', '', 'two', '', 'three', '', 'four'].join('\n')

/** xorshift32: the same run for the same seed. */
const dice = (seed: number) => (sides: number) => {
  seed ^= seed << 13
  seed ^= seed >>> 17
  seed ^= seed << 5
  return (seed >>> 0) % sides
}

let roll = dice(1)
let slowest = 1 // ms, of half an answer
let notes: ReturnType<typeof fakeNotes>
let looks = 0

function Sync() {
  useNotesSync()
  return <NoteRow />
}

/** ms go by, with Rust's thread at work every 20 of them. */
const wait = (ms: number) =>
  act(async () => {
    for (let done = 0; done < ms; done += 20) {
      looks += 20
      notes.work(looks % 2000 === 0)
      await vi.advanceTimersByTimeAsync(20)
    }
  })

/** The path the block shows; a text that went to a copy took it along. */
const pathOf = (i: number) => String(useUIStore.getState().noteRow.items[i]?.id)

function viewOf(i: number): EditorView {
  const text = document.querySelectorAll('.cm-content')[i]
  const view = text && EditorView.findFromDOM(text as HTMLElement)
  if (!view) throw new Error(`no editor ${i}`)
  return view
}

const type = (i: number, line: number, word: string) =>
  act(async () => {
    const view = viewOf(i)
    const at = view.state.doc.line(line + 1).to
    view.dispatch({ changes: { from: at, insert: word } })
  })

function writeThere(path: string, line: number, word: string): void {
  const lines = (notes.files.get(path) ?? '').split('\n')
  lines[line] += word
  notes.files.set(path, lines.join('\n'))
}

beforeEach(async () => {
  vi.useFakeTimers()
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get: () => 1000,
  })
  events.clear()
  notes = fakeNotes(
    { 'a.md': START, 'b.md': START },
    name => events.get(name)?.forEach(run => run()),
    () => 1 + roll(slowest)
  )
  const { openNote, editNote, getNoteStatus } = notes.commands
  vi.mocked(commands.openNote).mockImplementation(openNote)
  vi.mocked(commands.editNote).mockImplementation(editNote)
  vi.mocked(commands.getNoteStatus).mockImplementation(getNoteStatus)
  vi.mocked(commands.listLinkingNotes).mockResolvedValue({
    status: 'ok',
    data: [],
  })
})
afterEach(() => vi.useRealTimers())

async function show() {
  const { setNotePaths } = useUIStore.getState()
  act(() => setNotePaths(['a.md', 'b.md'], 'a.md'))
  const { unmount } = render(<Sync />)
  await wait(400)
  return unmount
}

// As the review found it: the one read met a letter that waited to be saved.
it.each([5, 60, 200, 400])(
  'shows what was written there while one typed on, %i ms an answer',
  async ms => {
    slowest = ms
    const unmount = await show()
    for (const pause of [680, 700, 720, 740, 800]) {
      await type(0, 0, ' x')
      await wait(pause)
      writeThere('a.md', 4, ' theirs')
      await type(0, 0, 'y')
      await wait(pause)
      await type(0, 0, 'z')
      await wait(8000)
      expect(viewOf(0).state.doc.toString()).toBe(notes.files.get('a.md'))
      expect(notes.files.get('a.md')).toMatch(/theirs$/m)
    }
    unmount()
  }
)

it('loses no word, shows what is in the file, and tells of every copy', async () => {
  let copies = 0
  for (const seed of [3, 7, 11, 19]) {
    roll = dice(seed)
    slowest = 1 + roll(300)
    const words: string[] = []
    const word = (by: string) => {
      words.push(`${by}${words.length}.`)
      return ` ${words.at(-1)}`
    }
    const unmount = await show()
    for (let step = 1; step <= 260; step++) {
      const i = roll(2)
      const isClose = roll(6) === 0
      if (roll(3) > 0) await type(i, isClose ? 4 : 2 * roll(2), word('mine'))
      else writeThere(pathOf(i), isClose ? 4 : 6, word('theirs'))
      await wait(roll(roll(2) ? 200 : 1500))
      if (step % 26 > 0) continue
      await wait(9000)
      const all = [...notes.files.values()].join('\n')
      for (const each of words) expect(all).toContain(each)
      for (const n of [0, 1])
        expect(viewOf(n).state.doc.toString()).toBe(notes.files.get(pathOf(n)))
    }
    unmount()
    const told = notes.notices.map(n => n.type === 'YourVersion' && n.copy)
    const kept = [...notes.files.keys()].filter(path => path.includes('yours'))
    expect(told.sort()).toEqual(kept.sort())
    copies += kept.length
    for (const path of kept) notes.files.delete(path)
    notes.notices.length = 0
  }
  expect(copies).toBeGreaterThan(3)
}, 120_000)
