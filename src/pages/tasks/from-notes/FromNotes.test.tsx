import { beforeEach, expect, it, vi } from 'vitest'
import { Toaster } from '@/components/ui/sonner'
import {
  commands,
  type NoteTodo,
  type NoteTodos,
  type TodoOutcome,
} from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  waitForToastsToClose,
} from '@/test/test-utils'
import { FromNotes } from './FromNotes'
import { withAsked } from './rows'

waitForToastsToClose()

const TODAY = '2026-12-30'

const todo = (title: string, more: Partial<NoteTodo> = {}): NoteTodo => ({
  place: {
    path: 'Lab/Checklist.md',
    version: '1',
    line: 1,
    words: `${title} ${more.day ?? TODAY}`,
    isDone: false,
  },
  title,
  day: TODAY,
  isDue: false,
  section: 'Form',
  ...more,
})

const todos = (now: NoteTodo[], earlier: NoteTodo[] = []): NoteTodos => ({
  now,
  nowCount: now.length,
  earlier,
  earlierCount: earlier.length,
  done: [],
})

const changeNoteTodo = vi.fn()
const findNoteTodo = vi.fn()
const undo = vi.fn()
const outcome = (data: TodoOutcome) =>
  changeNoteTodo.mockResolvedValue({ status: 'ok', data })

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(commands, { changeNoteTodo, findNoteTodo, undo })
  outcome({ type: 'Changed', undo: 7 })
  undo.mockResolvedValue({ status: 'ok', data: null })
})

const show = (all: NoteTodos) =>
  render(
    <>
      <FromNotes todos={all} today={TODAY} />
      <Toaster />
    </>
  )
const rows = () => [...document.querySelectorAll('[data-todo-row]')]

it('is not there without a to-do', () => {
  show(todos([]))
  expect(screen.queryByText('From notes')).toBeNull()
})

it('shows five and says how many more there are', () => {
  show(todos(Array.from({ length: 31 }, (_, i) => todo(`do ${i}`))))
  expect(rows()).toHaveLength(5)
  fireEvent.click(screen.getByText('26 more'))
  expect(rows()).toHaveLength(31)
})

it('has no "1 more"', () => {
  show(todos(Array.from({ length: 6 }, (_, i) => todo(`do ${i}`))))
  expect(rows()).toHaveLength(6)
})

it('folds those left over, and moves one to today', async () => {
  show(
    todos(
      [todo('form', { day: '2026-12-28', isDue: true })],
      [todo('ask Ann', { day: '2026-12-29' })]
    )
  )
  expect(screen.getByText('Due Dec 28').className).toContain('destructive')
  expect(screen.getAllByText('Checklist › Form')).toHaveLength(1)
  fireEvent.click(screen.getByText('Earlier, not done (1)'))
  expect(rows()).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: 'Today' }))
  await waitFor(() =>
    expect(changeNoteTodo).toHaveBeenCalledWith(
      expect.objectContaining({ line: 1 }),
      { type: 'Move', day: TODAY }
    )
  )
})

it('ticks, says where, and offers Undo', async () => {
  show(todos([todo('order the pump')]))
  fireEvent.click(screen.getByRole('checkbox', { name: 'order the pump' }))
  await screen.findByText('Ticked "order the pump" in Checklist')
  fireEvent.click(screen.getByText('Undo'))
  await waitFor(() => expect(undo).toHaveBeenCalledWith(7))
  // Right after it: sonner drops a message with the id of one that goes.
  outcome({ type: 'Changed', undo: 9 })
  fireEvent.click(screen.getByRole('checkbox', { name: 'order the pump' }))
  await waitFor(() => expect(screen.getAllByText('Undo')).not.toHaveLength(0))
  await screen.findByText('Ticked "order the pump" in Checklist')
})

it('asks before it ticks a line that says something else now', async () => {
  const now = todo('order two pumps')
  outcome({ type: 'Reworded', now })
  const old = todo('order the pump')
  const { rerender } = show(todos([todo('a'), old]))
  fireEvent.click(screen.getByRole('checkbox', { name: 'order the pump' }))
  await screen.findByText(
    'Another program changed this line. It now says "order two pumps 2026-12-30".'
  )
  // The list is read again: the question stays where it is.
  rerender(<FromNotes todos={todos([todo('a'), now])} today={TODAY} />)
  expect(rows()).toHaveLength(2)
  expect(screen.getByRole('alert')).toBeTruthy()
  outcome({ type: 'Changed', undo: 8 })
  fireEvent.click(screen.getByText('Tick it'))
  await waitFor(() =>
    expect(changeNoteTodo).toHaveBeenLastCalledWith(now.place, { type: 'Tick' })
  )
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
})

it('says that a line is gone', async () => {
  outcome({ type: 'Gone' })
  show(todos([todo('order the pump')]))
  fireEvent.click(screen.getByRole('checkbox'))
  await screen.findByText(
    'This line is no longer in "Checklist". Nothing was changed.'
  )
  fireEvent.click(screen.getByText('Take it off My Day'))
  expect(screen.queryByRole('alert')).toBeNull()
})

it('opens the note at the line, and has keys', async () => {
  findNoteTodo.mockResolvedValue({
    status: 'ok',
    data: { path: 'Lab/Checklist.md', mark: '- [ ] b 2026-12-30' },
  })
  show(todos([todo('a'), todo('b')]))
  const [first, second] = rows() as HTMLElement[]
  first?.focus()
  fireEvent.keyDown(first as HTMLElement, { key: 'ArrowDown' })
  expect(document.activeElement).toBe(second)
  fireEvent.keyDown(second as HTMLElement, { key: 'Enter' })
  await waitFor(() =>
    expect(useUIStore.getState().notePath).toBe('Lab/Checklist.md')
  )
  expect(useUIStore.getState().noteFocus).toEqual({
    after: '- [ ] b 2026-12-30',
  })
})

it('keeps the row of a question where it was', () => {
  const [a, b, c] = [todo('a'), todo('b'), todo('c')]
  const asked = { todo: b, change: { type: 'Tick' as const }, now: null, at: 1 }
  expect(withAsked([a, c], asked).map(t => t.title)).toEqual(['a', 'b', 'c'])
  expect(withAsked([a, b, c], asked)).toHaveLength(3)
  expect(withAsked([], asked)).toEqual([b])
})
