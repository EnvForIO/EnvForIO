import { beforeEach, expect, it, vi } from 'vitest'
import { commands, type MachineSample } from '@/lib/tauri-bindings'
import { useMonitorStore } from '@/store/monitor-store'
import { fireEvent, render, screen } from '@/test/test-utils'
import { CardGpus } from './CardGpus'
import { gpu, program, sample, server } from './made-up'

const isShown = vi.hoisted(() => ({ is: true }))
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    isVisible: () => Promise.resolve(isShown.is),
    isMinimized: () => Promise.resolve(false),
    onFocusChanged: () => Promise.resolve(() => undefined),
    onResized: () => Promise.resolve(() => undefined),
  }),
}))
const ok = (data: unknown) => () => Promise.resolve({ status: 'ok', data })
const asked = {
  monitorWatch: vi.fn().mockResolvedValue(null),
  monitorGlance: vi.fn().mockResolvedValue(null),
  openMonitor: vi.fn(),
}
const [a, b, c] = ['gpu01', 'gpu02', 'gpu03'].map(server) as [
  ReturnType<typeof server>,
  ReturnType<typeof server>,
  ReturnType<typeof server>,
]
const show = (machines: unknown[], latest: MachineSample[]) => {
  Object.assign(commands, asked, {
    listMachines: ok(machines),
    listMyNames: ok([]),
    listRunningJobs: ok([]),
    monitorLatest: () => Promise.resolve(latest),
  })
  return render(<CardGpus />)
}

beforeEach(() => {
  vi.clearAllMocks()
  isShown.is = true
  useMonitorStore.setState({ history: {}, errors: {}, lastSeen: {} })
})

it('shows what is free, whose the rest is, and what is not known', async () => {
  const now = Date.now()
  const mine = program({ mine: true, name: 'train.py', runningSecs: 7500 })
  show(
    [a, b, c],
    [
      { target: a, sample: sample([gpu(0, [mine]), gpu(1)], now - 40_000) },
      { target: b, sample: sample([gpu(0), gpu(1)], now - 3_600_000) },
      {
        target: c,
        sample: { ...sample([], now), error: 'Connection refused' },
      },
    ]
  )
  expect(await screen.findByText('1 of 2 free')).toBeInTheDocument()
  expect(screen.getByText('free').textContent).toBe('1 free') // not 3
  expect(screen.getByText('Reading…')).toBeInTheDocument()
  expect(screen.getByText(/^as of /)).toBeInTheDocument()
  expect(screen.getByText('Not answering')).toBeInTheDocument()
  expect(screen.getByText('gpu01, GPU 0')).toBeInTheDocument()
  expect(screen.getByText('2h 05m')).toBeInTheDocument()

  fireEvent.click(screen.getByText('train.py'))
  expect(asked.openMonitor).toHaveBeenLastCalledWith(a)
  fireEvent.click(screen.getByText('Open Monitor'))
  expect(asked.openMonitor).toHaveBeenLastCalledWith(null)
})

it('reads slowly, and not at all while it cannot be seen', async () => {
  const { unmount } = show([a], [])
  await vi.waitFor(() => expect(asked.monitorGlance).toHaveBeenCalledWith(true))
  unmount()
  expect(asked.monitorGlance).toHaveBeenLastCalledWith(false)
  asked.monitorGlance.mockClear()
  isShown.is = false
  show([a], [])
  await vi.waitFor(() => expect(asked.monitorGlance).toHaveBeenCalled())
  expect(asked.monitorGlance).not.toHaveBeenCalledWith(true)
  expect(asked.monitorWatch).not.toHaveBeenCalled()
})

it('has the user’s runs above the machines, and none that it cannot know', async () => {
  const runs = [1, 2, 3, 4].map(n =>
    program({
      pid: n,
      job: n,
      mine: true,
      name: `run${n}.py`,
      runningSecs: 90 - n,
    })
  )
  const now = Date.now()
  const { unmount } = show(
    [a, b],
    [
      {
        target: a,
        sample: sample(
          runs.map((r, i) => gpu(i, [r])),
          now
        ),
      },
      { target: b, sample: sample([gpu(0)], now) },
    ]
  )
  const first = await screen.findByText('run1.py')
  expect(
    first.compareDocumentPosition(screen.getByText('gpu02')) &
      Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy()
  expect(screen.queryByText('run4.py')).toBeNull()
  fireEvent.click(screen.getByText('and 1 more'))
  expect(asked.openMonitor).toHaveBeenLastCalledWith(null)
  unmount()

  useMonitorStore.setState({ history: {}, errors: {}, lastSeen: {} })
  show([a], [{ target: a, sample: { ...sample([], now), error: 'refused' } }])
  expect(await screen.findByText('No machine answers')).toBeInTheDocument()
  expect(screen.queryByText('My runs')).toBeNull()
})

it('says how to start without machines', async () => {
  show([], [])
  expect(await screen.findByText(/^Add a server in Monitor/)).toBeVisible()
})
