import { beforeEach, expect, it, vi } from 'vitest'
import { listen } from '@tauri-apps/api/event'
import { commands, type CardState, type DeskCard } from '@/lib/tauri-bindings'
import { act, fireEvent, render, screen } from '@/test/test-utils'
import { Card } from './Card'
import { OwnCard } from './OwnCard'

const ALL: DeskCard[] = ['todo', 'month', 'papers', 'gpus']
const state = (out: DeskCard[], pinned: DeskCard[] = []): CardState[] =>
  ALL.map(card => ({
    card,
    isOut: out.includes(card),
    isPinned: pinned.includes(card),
  }))
const asked = {
  takeOutCard: vi.fn(),
  putCardBack: vi.fn(),
  setCardPinned: vi.fn(),
  showCards: vi.fn(),
}
const none = () => Promise.resolve({ status: 'ok', data: [] })

let cards: CardState[] = []
/** What Rust tells every window. */
const tell = (event: string, payload: unknown = null) =>
  act(async () => {
    for (const [name, handler] of vi.mocked(listen).mock.calls)
      if (name === event) handler({ event, id: 0, payload })
  })

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  cards = state([])
  Object.assign(commands, asked, {
    getToday: () => Promise.resolve('2026-12-29'),
    listCards: () => Promise.resolve(cards),
    listDayTasks: none,
    listCalendarEvents: none,
    listCalendars: none,
    monthMarks: none,
    listSubmissions: none,
  })
})
const change = (to: CardState[]) => {
  cards = to
  return tell('cards-changed')
}
const tabs = () =>
  screen
    .getAllByRole('button', { pressed: false })
    .concat(screen.getAllByRole('button', { pressed: true }))
    .map(b => b.getAttribute('aria-label'))
    .sort()

it('has a tab for each card, and gives the open one its own window', async () => {
  render(<Card />)
  fireEvent.click(await screen.findByRole('button', { name: 'Month' }))
  fireEvent.click(
    screen.getByRole('button', { name: 'Open Month in its own window' })
  )
  expect(asked.takeOutCard).toHaveBeenCalledWith('month', null)
  expect(tabs()).toEqual(['GPUs', 'Month', 'Submissions', 'Tasks'])

  // It leaves mini mode, and comes back to where it was.
  await change(state(['month']))
  await vi.waitFor(() =>
    expect(tabs()).toEqual(['GPUs', 'Submissions', 'Tasks'])
  )
  await change(state([]))
  expect(
    await screen.findByRole('button', { name: 'Month', pressed: true })
  ).toBeInTheDocument()
})

it('takes the picked day along', async () => {
  render(<Card />)
  await screen.findByRole('button', { name: 'Tasks' })
  await tell('duo-day-selected', '2026-12-31')
  fireEvent.click(
    screen.getByRole('button', { name: 'Open Tasks in its own window' })
  )
  expect(asked.takeOutCard).toHaveBeenCalledWith('todo', '2026-12-31')
})

it('says where the cards are when none is left', async () => {
  render(<Card />)
  await screen.findByRole('button', { name: 'Tasks' })
  await change(state(ALL))
  fireEvent.click(await screen.findByText('Show cards'))
  expect(asked.showCards).toHaveBeenCalled()
  fireEvent.click(screen.getByText('Put all back'))
  expect(asked.putCardBack.mock.calls).toEqual(ALL.map(card => [card]))
})

it('is pinned and put back in its own window', async () => {
  render(<OwnCard card="papers" />)
  expect(await screen.findByText('Submissions')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Keep on top' }))
  expect(asked.setCardPinned).toHaveBeenCalledWith('papers', true)
  await change(state(['papers'], ['papers']))
  fireEvent.click(
    await screen.findByRole('button', { name: 'Stop keeping on top' })
  )
  expect(asked.setCardPinned).toHaveBeenLastCalledWith('papers', false)
  fireEvent.click(
    screen.getByRole('button', { name: 'Put back into mini mode' })
  )
  expect(asked.putCardBack).toHaveBeenCalledWith('papers')
})

it('keeps a half-typed task over tabs and windows until it is added', async () => {
  const createDayTask = vi.fn(none)
  Object.assign(commands, { createDayTask })
  const box = () => screen.findByPlaceholderText<HTMLInputElement>('Add a task')
  const mini = render(<Card />)
  fireEvent.change(await box(), { target: { value: 'half typed' } })
  fireEvent.click(screen.getByRole('button', { name: 'Month' }))
  fireEvent.click(screen.getByRole('button', { name: 'Tasks' }))
  expect(await box()).toHaveValue('half typed')
  mini.unmount()
  // Another window: it has only what is kept on this PC.
  const own = render(<OwnCard card="todo" />)
  expect(await box()).toHaveValue('half typed')
  fireEvent.change(await box(), { target: { value: 'half typed task' } })
  own.unmount()
  render(<Card />)
  expect(await box()).toHaveValue('half typed task')
  fireEvent.keyDown(await box(), { key: 'Enter' })
  await vi.waitFor(() =>
    expect(createDayTask).toHaveBeenCalledWith('half typed task', '2026-12-29')
  )
  expect(await box()).toHaveValue('')
  expect(localStorage.getItem('duo-card-draft')).toBeNull()
})
