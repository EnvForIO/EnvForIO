import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import '@/i18n'
import { commands } from '@/lib/tauri-bindings'
import { goBack, startHistory, useHistoryStore } from '@/lib/history/history'
import { useLibraryStore } from '@/store/library-store'
import { useUIStore } from '@/store/ui-store'
import { useMapStore } from './map-store'
import { openInLibrary } from './open-in-library'
import { PaperMapPage } from './PaperMapPage'
import { mapOf, paper } from './test-map'

vi.mock('@/lib/tauri-bindings', async original => ({
  ...(await original()),
  commands: {
    getPaperMap: vi.fn(),
    getZoteroItem: vi.fn().mockResolvedValue({ status: 'ok', data: null }),
  },
}))
const nothing = vi.fn()
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe = nothing
    unobserve = nothing
    disconnect = nothing
  }
)

HTMLCanvasElement.prototype.getContext = () => null // not in jsdom

const map = mapOf(
  [
    paper('AAAA1111', { title: 'The centre' }),
    paper('BBBB1111', { title: 'Twin', year: 2010, hasNotes: true }),
    paper('CCCC1111', { title: 'Newer', year: 2024, citedHere: 0 }),
  ],
  [{ a: 'AAAA1111', b: 'BBBB1111', weight: 0.5, cites: true }]
)
const target = { id: 'AAAA1111', title: 'The centre' }
const ok = <T,>(data: T) => ({ status: 'ok' as const, data })
const answer = vi.mocked(commands.getPaperMap)

const show = () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PaperMapPage />
    </QueryClientProvider>
  )
  return userEvent.setup()
}
const titles = () =>
  screen
    .getAllByRole('listitem')
    .map(li => li.querySelector('.font-medium')?.textContent)

let stop: () => void = () => undefined
beforeEach(async () => {
  vi.clearAllMocks()
  answer.mockResolvedValue(ok(map))
  useUIStore.setState({ page: null })
  useHistoryStore.setState({ steps: [], at: 0 })
  stop()
  stop = startHistory()
  openInLibrary(target.id)
  await Promise.resolve()
  useMapStore.getState().open(target)
})

it('does everything from the keyboard, without the picture', async () => {
  const user = show()
  const row = await screen.findByRole('button', { name: /Twin/ })
  expect(row).toHaveTextContent('With notes')
  expect(row).toHaveTextContent('Cited by 1 of your papers')
  await user.click(screen.getByRole('button', { name: 'Year' }))
  expect(titles()).toEqual(['Newer', 'Twin'])

  act(() => screen.getByRole('button', { name: /Newer/ }).focus())
  await user.keyboard('{ArrowDown}{Enter}')
  expect(screen.getByRole('heading', { name: 'Twin' })).toBeInTheDocument()
  await user.keyboard('{Escape}')
  await vi.waitFor(() =>
    expect(screen.getByRole('button', { name: /Twin/ })).toHaveFocus()
  )
  await user.click(screen.getByRole('radio', { name: 'Cites 1' }))
  expect(titles()).toEqual(['Twin'])
  await user.click(screen.getByRole('radio', { name: 'Cited by 0' }))
  expect(screen.queryByRole('listitem')).toBeNull()
})

it('centres on another paper, steps back and returns to the Library', async () => {
  const user = show()
  await user.click(await screen.findByRole('button', { name: /Newer/ }))
  await user.click(screen.getByRole('button', { name: 'Center the map here' }))
  expect(answer.mock.lastCall).toEqual([{ item: 'CCCC1111' }])
  await goBack()
  await vi.waitFor(() =>
    expect(answer.mock.lastCall).toEqual([{ item: 'AAAA1111' }])
  )
  await goBack()
  await vi.waitFor(() => expect(useUIStore.getState().page).toBe('papers'))
  expect(useLibraryStore.getState().focusItemKey).toBe('AAAA1111')
})

it('says so when nothing in the library is close to a paper', async () => {
  answer.mockResolvedValue(ok(mapOf([paper('AAAA1111')])))
  show()
  expect(await screen.findByText('No map for this paper yet')).toBeVisible()
})

it('does not say none where citations were never read', async () => {
  answer.mockResolvedValue(ok({ ...map, links: [], hasCitations: false }))
  const user = show()
  const row = await screen.findByRole('button', { name: /Newer/ })
  expect(screen.getByText(/^Citations are not read yet/)).toBeVisible()
  expect(screen.queryByText(/^Cite(s|d by) 0/)).toBeNull()
  await user.click(row)
  expect(screen.queryByText(/Not cited/)).toBeNull()
})
