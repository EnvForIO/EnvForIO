import { beforeEach, expect, it, vi } from 'vitest'
import { commands, type DayNews, type JobRecord } from '@/lib/tauri-bindings'
import type * as Bindings from '@/lib/tauri-bindings'
import { useHistoryStore } from '@/lib/history/history'
import { fireEvent, render, screen, waitFor } from '@/test/test-utils'
import { DayStart } from './DayStart'

vi.mock('@/lib/tauri-bindings', async original => {
  const real = await original<typeof Bindings>()
  const ok = (data: unknown) =>
    vi.fn().mockResolvedValue({ status: 'ok', data })
  return {
    ...real,
    commands: {
      listEndedJobs: vi.fn(),
      getDayNews: vi.fn(),
      clearDayNews: ok(null),
      getLastNote: ok({
        path: 'Draft.md',
        at: 1,
        words: 'So we',
        mark: 'So we',
      }),
      getLastPaper: ok(null),
      listMachines: ok([]),
      listMyNames: ok([]),
      listAlertMachines: ok([]),
      listRunningJobs: ok([]),
      listProjects: ok([]),
      getTodayLine: ok(null),
      getCheckIns: ok(null),
      getProjectHealth: ok([]),
    },
  }
})

const BEGAN = 1_000_000

const run = (id: number) =>
  ({
    id,
    target: { kind: 'ssh', host: 'lab' },
    name: `run${id}.py`,
    gpus: [0],
    startedAt: 0,
    lastSeenAt: 3_600_000,
    endedAt: 3_600_000,
    aim: `seed ${id}`,
    result: '',
    outcome: null,
    idea: null,
  }) as unknown as JobRecord

function given(ended: number[], news: Partial<DayNews>) {
  vi.mocked(commands.listEndedJobs).mockResolvedValue({
    status: 'ok',
    data: ended.map(run),
  })
  vi.mocked(commands.getDayNews).mockResolvedValue({
    status: 'ok',
    data: { since: 0, began: BEGAN, runIds: [], deadlines: [], ...news },
  })
  render(<DayStart />)
}

beforeEach(() => useHistoryStore.setState({ recent: [] }))

it('shows two runs, the others when asked, and clears only these', async () => {
  // Run 9 ended before that: it is for Monitor alone.
  given([4, 3, 2, 1, 9], { runIds: [4, 3, 2, 1] })
  expect(await screen.findAllByText(/^seed/)).toHaveLength(2)
  fireEvent.click(screen.getByText('2 more'))
  expect(screen.getAllByText(/^seed/)).toHaveLength(4)
  fireEvent.click(screen.getByText('seed 3'))
  expect(screen.getByRole('textbox')).toHaveFocus()
  fireEvent.click(screen.getByText('Clear'))
  await waitFor(() =>
    expect(commands.clearDayNews).toHaveBeenCalledWith([4, 3, 2, 1], [])
  )
})

it('takes a run off My Day only, with its cross', async () => {
  given([1], { runIds: [1] })
  fireEvent.click(await screen.findByText('seed 1'))
  fireEvent.click(await screen.findByLabelText('Clear seed 1'))
  await waitFor(() =>
    expect(commands.clearDayNews).toHaveBeenLastCalledWith([1], [])
  )
})

it('has no heading for news without any', async () => {
  given([9], {})
  expect(await screen.findByText('Where you stopped')).toBeInTheDocument()
  expect(screen.queryByText('Clear')).toBeNull()
})

it('leaves out what was opened today', async () => {
  const thing = { kind: 'note' as const, id: 'Draft.md' }
  useHistoryStore.setState({ recent: [{ thing, since: BEGAN + 1 }] })
  given([1], { runIds: [1] })
  expect(await screen.findByText('Clear')).toBeInTheDocument()
  expect(screen.queryByText('Where you stopped')).toBeNull()
})
