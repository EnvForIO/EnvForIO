import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import '@/i18n'
import { commands, type PaperMap } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import { useMapStore } from './map-store'
import { PaperMapPage } from './PaperMapPage'
import { paper } from './test-map'

vi.mock('@/lib/tauri-bindings', async original => ({
  ...(await original()),
  commands: {
    getPaperMap: vi.fn(),
    findPaperMatches: vi.fn(),
    confirmPaperMatch: vi.fn(),
    openInZotero: vi.fn(),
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

const map: PaperMap = {
  readAt: '2026-12-27T09:00:00Z',
  content: {
    centre: paper('W0', { title: 'The centre' }),
    near: [
      { paper: paper('W1', { title: 'Twin', year: 2010 }), closeness: 1 },
      { paper: paper('W2', { title: 'Newer', year: 2024 }), closeness: 0.4 },
    ],
    links: [{ a: 'W0', b: 'W1', weight: 0.5 }],
    earlier: [{ paper: paper('W8', { title: 'The root' }), count: 3 }],
    later: [],
  },
  owned: [{ workId: 'W1', paperId: null, zoteroKey: 'KEY', hasNotes: false }],
}
const target = { workId: null, doi: '10.1234/a', arxivId: null, title: 'Mine' }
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

beforeEach(() => {
  vi.clearAllMocks()
  useMapStore
    .getState()
    .open(target, () => useUIStore.getState().openPage('papers'))
})

it('does everything from the keyboard, without the picture', async () => {
  answer.mockResolvedValue(ok(map))
  const user = show()
  const row = await screen.findByRole('button', { name: /Twin/ })
  expect(row).toHaveTextContent('In your library')
  await user.click(screen.getByRole('button', { name: 'Year' }))
  expect(titles()).toEqual(['Newer', 'Twin'])

  act(() => screen.getByRole('button', { name: /Newer/ }).focus())
  await user.keyboard('{ArrowDown}{Enter}')
  expect(screen.getByRole('heading', { name: 'Twin' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Open in Zotero' }))
  expect(commands.openInZotero).toHaveBeenCalledWith('KEY', 'Item')

  await user.keyboard('{Escape}')
  await vi.waitFor(() =>
    expect(screen.getByRole('button', { name: /Twin/ })).toHaveFocus()
  )
  await user.click(screen.getByRole('radio', { name: 'Earlier' }))
  expect(screen.getByRole('listitem')).toHaveTextContent(
    'Cited by 3 papers here'
  )
})

it('centres on another paper and steps back', async () => {
  answer.mockResolvedValue(ok(map))
  const user = show()
  await user.click(await screen.findByRole('button', { name: /Newer/ }))
  await user.click(screen.getByRole('button', { name: 'Centre the map here' }))
  expect(answer.mock.lastCall).toMatchObject([{ workId: 'W2' }, false])

  await user.click(
    screen.getByRole('button', { name: 'Back to the map before' })
  )
  expect(useMapStore.getState().trail).toEqual([target])
  await user.click(
    await screen.findByRole('button', { name: 'Back to the paper' })
  )
  expect(useUIStore.getState().page).toBe('papers')
})

it('asks which paper it is when the ids lead nowhere', async () => {
  answer.mockResolvedValueOnce(ok(null)).mockResolvedValue(ok(map))
  vi.mocked(commands.findPaperMatches).mockResolvedValue(
    ok([paper('W5', { title: 'Mine too' })])
  )
  vi.mocked(commands.confirmPaperMatch).mockResolvedValue(ok(null))
  const user = show()
  await user.click(
    await screen.findByRole('button', { name: 'This one: Mine too' })
  )
  expect(commands.confirmPaperMatch).toHaveBeenCalledWith(target, 'W5')
  expect(
    await screen.findByRole('button', { name: /Twin/ })
  ).toBeInTheDocument()
})

it('says when to try again, and asks only then', async () => {
  const error = { type: 'Limited' as const, retry_at: Date.now() + 1000 }
  answer.mockResolvedValue({ status: 'error', error })
  const user = show()
  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent(/Try again after .*\d:\d\d/)
  expect(answer).toHaveBeenCalledTimes(1)
  answer.mockResolvedValue(ok(map))
  await user.click(within(alert).getByRole('button', { name: 'Try again' }))
  expect(
    await screen.findByRole('button', { name: /Twin/ })
  ).toBeInTheDocument()
})
