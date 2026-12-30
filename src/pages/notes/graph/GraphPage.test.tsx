import { act, fireEvent, render, screen, waitFor } from '@/test/test-utils'
import { afterAll, beforeEach, expect, it, vi } from 'vitest'
import { goBack, startHistory, useHistoryStore } from '@/lib/history/history'
import { commands } from '@/lib/tauri-bindings'
import type * as Bindings from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import { openGraph, openGraphAround, useGraphStore } from './graph-store'
import { GraphPage } from './GraphPage'
import { graphOf } from './test-graph'

// The waits below are of these timers: a busy computer makes no difference.
vi.useFakeTimers({ shouldAdvanceTime: true })
afterAll(() => void vi.useRealTimers())

const ok = <T,>(data: T) => ({ status: 'ok' as const, data })
vi.mock('@/lib/tauri-bindings', async original => ({
  ...(await original<typeof Bindings>()),
  commands: {
    getNotesState: vi.fn(),
    getNotesGraph: vi.fn(),
    setNotesPageOpen: vi.fn().mockResolvedValue(null),
    listNotes: vi.fn(),
    createNote: vi.fn(),
    peekNote: vi
      .fn()
      .mockResolvedValue({ status: 'ok', data: { text: '', changedOn: null } }),
    getToday: vi.fn().mockResolvedValue('2026-12-29'),
  },
}))
vi.mock('@/components/note-editor', () => ({ NotePeek: () => null }))
HTMLCanvasElement.prototype.getContext = () => null // not in jsdom

const state = {
  folder: { path: 'C:\\Notes', name: 'Notes' },
  problem: null,
  reading: false,
  lastNote: null,
  openNotes: [],
  recent: [],
  notices: [],
}
const graph = graphOf(
  ['Alone'],
  ['Hub > Leaf', 'Hub > idea:1', 'Other > Hub', 'Leaf > Far', 'Hub > missing:x']
)

let stop: () => void = () => undefined
beforeEach(() => {
  vi.mocked(commands.getNotesState).mockResolvedValue(state)
  vi.mocked(commands.getNotesGraph).mockResolvedValue(ok(graph))
  vi.mocked(commands.listNotes).mockResolvedValue({
    folders: [],
    notes: ['Hub.md', 'Leaf.md'],
  })
  useGraphStore.getState().forget()
  useUIStore.setState({ page: 'noteGraph', notePath: null })
  useHistoryStore.setState({ steps: [], at: 0 })
  stop()
  stop = startHistory()
})

const list = () => screen.findByRole('listbox')
const names = () =>
  screen
    .getAllByRole('option')
    .map(row => row.querySelector('.truncate')?.textContent)
const press = (element: Element, ...keys: string[]) =>
  keys.forEach(key => fireEvent.keyDown(element, { key }))

it('can be used from the keyboard, without the picture', async () => {
  render(<GraphPage />)
  const box = await list()
  await waitFor(() => expect(names()[0]).toBe('Hub'))
  expect(screen.getByText('5 notes, 5 links')).toBeInTheDocument()

  const search = screen.getByLabelText('Search the graph')
  press(search, 'ArrowDown')
  expect(box).toHaveFocus()
  press(box, 'ArrowDown', 'ArrowDown', 'Home')
  expect(screen.getByRole('option', { selected: true })).toHaveTextContent(
    'Hub'
  )
  expect(screen.getByText('Links to 3, linked from 1 note')).toBeInTheDocument()
  press(box, 'Escape')
  expect(screen.queryByRole('option', { selected: true })).toBeNull()

  press(box, 'Home', 'Enter')
  await waitFor(() =>
    expect(useUIStore.getState()).toMatchObject({
      page: 'notes',
      notePath: 'Hub.md',
    })
  )
})

it('has the keyboard in the list on arrival and after "Center here"', async () => {
  render(<GraphPage />)
  const box = await list()
  await waitFor(() => expect(box).toHaveFocus())
  press(box, 'Home')
  const button = await screen.findByRole('button', { name: 'Center here' })
  button.focus()
  fireEvent.click(button)
  await waitFor(() => expect(box).toHaveFocus())
  // A switch keeps the focus it has.
  const all = screen.getByRole('radio', { name: 'All notes' })
  all.focus()
  fireEvent.click(all)
  await act(() => vi.advanceTimersByTimeAsync(150))
  expect(all).toHaveFocus()
})

it('waits for the palette to close', async () => {
  const palette = document.createElement('div')
  palette.setAttribute('role', 'dialog')
  document.body.append(palette)
  render(<GraphPage />)
  const box = await list()
  await act(() => vi.advanceTimersByTimeAsync(150))
  expect(box).not.toHaveFocus()
  palette.remove()
  await waitFor(() => expect(box).toHaveFocus())
})

it('picks what was found with Enter, and goes on with Down', async () => {
  render(<GraphPage />)
  await list()
  const search = screen.getByLabelText('Search the graph')
  const picked = () => screen.getByRole('option', { selected: true })
  press(search, 'Enter')
  expect(useGraphStore.getState().picked).toBeNull()
  fireEvent.change(search, { target: { value: 'a' } })
  await waitFor(() => expect(names()[0]).toBe('Leaf'))
  press(search, 'Enter')
  expect(picked()).toHaveTextContent('Leaf')
  press(search, 'ArrowDown')
  expect(picked()).toHaveTextContent(names()[1] ?? '')
  fireEvent.change(search, { target: { value: 'le' } })
  await waitFor(() => expect(names()).toEqual(['Leaf']))
  press(search, 'ArrowDown')
  expect(picked()).toHaveTextContent('Leaf')
  expect(await list()).toHaveFocus()
})

it('shows what is around a note, in one or two steps', async () => {
  openGraphAround('Hub.md')
  render(<GraphPage />)
  expect(await screen.findByRole('heading', { name: 'Hub' })).toBeVisible()
  expect(screen.getByText('Links to')).toBeInTheDocument()
  expect(screen.getByText('Linked from')).toBeInTheDocument()
  expect(names()).not.toContain('Far')
  fireEvent.click(screen.getByRole('radio', { name: '2 steps' }))
  await waitFor(() => expect(names()).toContain('Far'))
  fireEvent.click(screen.getByRole('radio', { name: 'All notes' }))
  await waitFor(() => expect(names()).toContain('Alone'))
})

it('hides kinds and notes without links, and brings them back', async () => {
  render(<GraphPage />)
  await list()
  const toggle = (name: RegExp) =>
    fireEvent.click(screen.getByRole('button', { name }))
  await waitFor(() => expect(names()).toContain('idea 1'))
  toggle(/^Ideas/)
  expect(names()).not.toContain('idea 1')
  toggle(/^Without links/)
  expect(names()).not.toContain('Alone')
  toggle(/^Notes ?\d/)
  toggle(/^Not written yet/)
  expect(screen.getByText('Everything is hidden')).toBeInTheDocument()
  toggle(/^Notes ?\d/)
  expect(screen.queryByText('Everything is hidden')).toBeNull()
})

it('finds by name', async () => {
  render(<GraphPage />)
  await list()
  const search = screen.getByLabelText('Search the graph')
  fireEvent.change(search, { target: { value: 'lea' } })
  await waitFor(() => expect(names()).toEqual(['Leaf']))
  expect(screen.getByText('1 found')).toBeInTheDocument()
  fireEvent.change(search, { target: { value: 'zzz' } })
  expect(await screen.findByText(/^Nothing has all/)).toBeInTheDocument()
})

it('makes a note that is not written yet by its button only', async () => {
  vi.mocked(commands.createNote).mockResolvedValue(ok('x.md'))
  render(<GraphPage />)
  const box = await list()
  await waitFor(() => expect(names()).toContain('missing x'))
  fireEvent.click(screen.getByText('missing x'))
  press(box, 'Enter')
  expect(commands.createNote).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Create note' }))
  await waitFor(() => expect(commands.createNote).toHaveBeenCalledWith('', 'x'))
})

it('goes back from one centre to the one before, and to the note', async () => {
  useUIStore.getState().openNote('Hub.md')
  await Promise.resolve()
  openGraph()
  await Promise.resolve()
  expect(useGraphStore.getState().picked).toBe('note:Hub.md')
  useGraphStore.setState({ picked: 'note:Other.md' })
  await Promise.resolve()
  openGraphAround('Leaf.md')
  await Promise.resolve()
  await goBack()
  expect(useGraphStore.getState()).toMatchObject({
    centre: null,
    picked: 'note:Other.md',
  })
  await goBack()
  expect(useUIStore.getState()).toMatchObject({
    page: 'notes',
    notePath: 'Hub.md',
  })
})

it('says so when there is nothing, or the centre is gone', async () => {
  openGraphAround('Deleted.md')
  const { unmount } = render(<GraphPage />)
  expect(await screen.findByText('It is no longer there')).toBeVisible()
  unmount()
  useGraphStore.getState().forget()
  vi.mocked(commands.getNotesGraph).mockResolvedValue(
    ok({ nodes: [], links: [] })
  )
  render(<GraphPage />)
  expect(await screen.findByText('No notes yet')).toBeVisible()
})

it('follows a renamed folder', () => {
  openGraphAround('a/One.md')
  useGraphStore.getState().follow('a', 'b')
  expect(useGraphStore.getState().centre).toBe('note:b/One.md')
})
