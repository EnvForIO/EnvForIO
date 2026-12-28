/**
 * Nothing typed into an idea is lost: against a small backend that answers
 * late, in the order asked, and can be told to fail.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Toaster } from '@/components/ui/sonner'
import type { Idea, IdeaUpdate } from '@/lib/tauri-bindings'
import type * as Bindings from '@/lib/tauri-bindings'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  waitForToastsToClose,
} from '@/test/test-utils'
import { IdeasPage } from './IdeasPage'

waitForToastsToClose()

const db = vi.hoisted(() => ({
  ideas: new Map<number, Idea>(),
  notes: new Map<number, string>(),
  fail: false,
}))

vi.mock('@/lib/tauri-bindings', async original => {
  const real = await original<typeof Bindings>()
  const LATE = 30 // ms
  const late = <T,>(run: () => T) => {
    // Rust runs the command when it arrives; only the answer is late.
    let answer: unknown
    try {
      answer = { status: 'ok', data: structuredClone(run()) }
    } catch (error) {
      answer = { status: 'error', error }
    }
    return new Promise(done => setTimeout(() => done(answer), LATE))
  }
  const get = (id: number) => {
    const idea = db.ideas.get(id)
    if (!idea) throw { type: 'NotFound', what: 'idea', id }
    return idea
  }
  const write = () => {
    if (db.fail) throw { type: 'Database', message: 'disk full' }
  }
  const tags = [
    { id: 1, name: 'vision', color: '#64748b' },
    { id: 2, name: 'health', color: '#64748b' },
  ]
  return {
    ...real,
    commands: {
      listIdeas: () => late(() => [...db.ideas.values()]),
      getIdeaCounts: () =>
        late(() => ({
          all: 2,
          pinned: 0,
          unfinished: 2,
          byStatus: [],
          byTag: [],
        })),
      getIdea: (id: number) => late(() => get(id)),
      updateIdea: (id: number, { tagIds, ...rest }: IdeaUpdate) =>
        late(() => {
          write()
          if (rest.title.trim() === '')
            throw { type: 'Invalid', message: 'the name is empty' }
          const saved = {
            ...get(id),
            ...rest,
            tags: tags.filter(tag => tagIds.includes(tag.id)),
          }
          db.ideas.set(id, saved)
          return saved
        }),
      deleteIdea: (id: number) => late(() => (get(id), db.ideas.delete(id), 5)),
      getIdeaNotes: (id: number) =>
        late(() => (get(id), db.notes.get(id) ?? '')),
      setIdeaNotes: (id: number, notes: string) =>
        late(() => (write(), db.notes.set(id, notes), null)),
      listTags: () => late(() => tags),
      listProjects: () => late(() => []),
      listConferences: () => late(() => ({ conferences: [] })),
      listIdeaPapers: () => late(() => []),
      listIdeaSteps: () => late(() => []),
      listIdeaLinks: () => late(() => []),
      getToday: () => Promise.resolve('2026-12-27'),
    },
  }
})

const make = (id: number, title: string) =>
  db.ideas.set(id, {
    id,
    title,
    description: '',
    status: 'Spark',
    priority: 0,
    isPinned: false,
    venue: '',
    deadline: null,
    projectId: null,
    tags: [],
    stepCount: 0,
    stepsDone: 0,
    currentStep: null,
    openTodos: 0,
    openProblems: 0,
    logCount: 0,
  } as unknown as Idea)

const settle = () => act(() => new Promise(done => setTimeout(done, 400)))
const row = (name: string) => screen.findByRole('button', { name })
const field = (name: string) =>
  screen.findByRole<HTMLInputElement>('textbox', { name })

/** Type and leave the field, as a click elsewhere does. */
async function type(name: string, text: string) {
  const input = await field(name)
  input.focus()
  fireEvent.change(input, { target: { value: text } })
  fireEvent.blur(input)
}

beforeEach(async () => {
  db.ideas.clear()
  db.notes.clear()
  db.fail = false
  make(1, 'First')
  make(2, 'Second')
  render(
    <>
      <IdeasPage />
      <Toaster />
    </>
  )
  fireEvent.click(await row('First'))
  await field('Description')
})

describe('what is typed into an idea', () => {
  it('is there on return before the save is done, and is not saved over', async () => {
    fireEvent.click(await row('Second'))
    await settle()
    fireEvent.click(await row('First'))
    await type('Description', 'long text')
    fireEvent.click(await row('Second'))
    fireEvent.click(await row('First'))
    const back = await field('Description')
    expect(back.value).toBe('long text')
    await settle()
    back.focus()
    fireEvent.blur(back)
    await settle()
    expect(db.ideas.get(1)?.description).toBe('long text')
  })

  it('keeps notes when the tab changes', async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Notes' }))
    fireEvent.click(await screen.findByText(/Click to write notes/))
    const editor = await screen.findByPlaceholderText(/Markdown with LaTeX/)
    fireEvent.change(editor, { target: { value: 'precious' } })
    fireEvent.blur(editor)
    fireEvent.click(screen.getByRole('button', { name: /^Todos/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Notes' }))
    fireEvent.click(await screen.findByText('precious'))
    fireEvent.blur(await screen.findByDisplayValue('precious'))
    await settle()
    expect(db.notes.get(1)).toBe('precious')
  })

  it('is saved while the title is empty, and the title comes back', async () => {
    await type('Title', '')
    await type('Description', 'still saved')
    await settle()
    expect(db.ideas.get(1)).toMatchObject({
      title: 'First',
      description: 'still saved',
    })
    expect((await field('Title')).value).toBe('First')
  })

  it('stays, says so and can be tried again when saving fails', async () => {
    db.fail = true
    await type('Description', 'unlucky')
    expect(await screen.findByText('Not saved: disk full')).toBeVisible()
    expect((await field('Description')).value).toBe('unlucky')
    db.fail = false
    fireEvent.click(screen.getByText('Try again'))
    await settle()
    expect(db.ideas.get(1)?.description).toBe('unlucky')
    expect(screen.queryByText('Not saved: disk full')).toBeNull()
  })

  it('is saved when the page goes away without a blur', async () => {
    const input = await field('Description')
    fireEvent.change(input, { target: { value: 'half a sent' } })
    fireEvent.click(await row('Second')) // no blur: as a shortcut would
    await settle()
    expect(db.ideas.get(1)?.description).toBe('half a sent')
  })
})

it('keeps both of two changes made at once', async () => {
  fireEvent.click(await row('#vision'))
  fireEvent.click(await row('#health'))
  fireEvent.click(await row('Pin'))
  await type('Venue', 'MICCAI')
  await settle()
  expect(db.ideas.get(1)).toMatchObject({
    tags: [{ id: 1 }, { id: 2 }],
    isPinned: true,
    venue: 'MICCAI',
  })
})

it('keeps the idea picked while another is being deleted', async () => {
  await settle()
  fireEvent.click(await row('Delete idea'))
  fireEvent.click(await row('Second'))
  await settle()
  expect((await field('Title')).value).toBe('Second')
  expect(db.ideas.has(1)).toBe(false)
  await waitFor(() => expect(screen.getByText('Undo')).toBeVisible())
})

it('saves what was typed before the idea is deleted, so Undo has it', async () => {
  let atDelete: string | undefined
  await type('Description', 'last words')
  const remove = db.ideas.delete.bind(db.ideas)
  vi.spyOn(db.ideas, 'delete').mockImplementationOnce(id => {
    atDelete = db.ideas.get(id)?.description
    return remove(id)
  })
  fireEvent.click(await row('Delete idea'))
  await settle()
  expect(atDelete).toBe('last words')
  expect(screen.queryByText(/Not saved/)).toBeNull()
})
