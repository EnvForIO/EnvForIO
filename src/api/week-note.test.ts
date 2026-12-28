/** The week's note is opened, never changed, unless the user says so. */
import { beforeEach, expect, it, vi } from 'vitest'
import { commands } from '@/lib/tauri-bindings'
import type * as Bindings from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import { draftWeekNote } from './week-note'

const { notice } = vi.hoisted(() => ({ notice: vi.fn() }))
vi.mock('@/lib/notice', () => ({ notice }))
vi.mock('@/lib/tauri-bindings', async original => ({
  ...(await original<typeof Bindings>()),
  commands: {
    getNotesState: vi.fn(),
    openWeekNote: vi.fn(),
    addToWeekNote: vi.fn(),
  },
}))

const path = 'Weekly/2026-W53.md'
const week = '2026-12-28'

beforeEach(() => {
  vi.clearAllMocks()
  useUIStore.setState({ page: 'stats', notePath: null })
  vi.mocked(commands.getNotesState).mockResolvedValue({
    folder: { path: '/n', name: 'n' },
  } as never)
  vi.mocked(commands.addToWeekNote).mockResolvedValue({
    status: 'ok',
    data: path,
  })
})

const found = (note: { path: string | null; news: number }) =>
  vi
    .mocked(commands.openWeekNote)
    .mockResolvedValue({ status: 'ok', data: { ...note, week } })

it('opens a new one without a word', async () => {
  found({ path, news: 0 })
  await draftWeekNote(-1)
  expect(commands.openWeekNote).toHaveBeenCalledWith(-1)
  expect(useUIStore.getState()).toMatchObject({ page: 'notes', notePath: path })
  expect(notice).not.toHaveBeenCalled()
})

it('adds what is new only on a click', async () => {
  found({ path, news: 3 })
  await draftWeekNote(0)
  const [text, options] = notice.mock.calls[0] as [
    string,
    { action: { onClick: () => void } },
  ]
  expect(text).toContain('3 new things')
  expect(commands.addToWeekNote).not.toHaveBeenCalled()
  options.action.onClick()
  await vi.waitFor(() =>
    expect(commands.addToWeekNote).toHaveBeenCalledWith(week)
  )
})

it('says what to do without a folder, and when there is nothing', async () => {
  found({ path: null, news: 0 })
  await draftWeekNote(0)
  expect(useUIStore.getState().page).toBe('stats')
  expect(notice).toHaveBeenCalledOnce()

  vi.mocked(commands.getNotesState).mockResolvedValue({ folder: null } as never)
  vi.mocked(commands.openWeekNote).mockClear()
  await draftWeekNote(0)
  expect(useUIStore.getState().page).toBe('notes')
  expect(commands.openWeekNote).not.toHaveBeenCalled()
  expect(notice).toHaveBeenCalledTimes(2)
})
