import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  commands,
  type GpuSample,
  type JobRecord,
  type Sample,
} from '@/lib/tauri-bindings'
import type * as Bindings from '@/lib/tauri-bindings'
import { useJobStore } from '@/store/job-store'
import { useMonitorStore } from '@/store/monitor-store'
import { act, fireEvent, render, screen, waitFor } from '@/test/test-utils'
import { MonitorPage } from './MonitorPage'

vi.mock('@/lib/tauri-bindings', async original => {
  const real = await original<typeof Bindings>()
  const ok = (data: unknown) =>
    vi.fn().mockResolvedValue({ status: 'ok', data })
  return {
    ...real,
    commands: {
      listMachines: ok([{ kind: 'ssh', host: 'lab' }]),
      listMyNames: ok([]),
      setMyName: ok(['root']),
      listAlertMachines: ok([]),
      setMachineAlerts: ok([{ kind: 'ssh', host: 'lab' }]),
      listRunningJobs: ok([]),
      listEndedJobs: vi.fn(),
      listPastJobs: vi.fn(),
      listJobIdeas: ok([{ id: 9, title: 'EMA teacher' }]),
      changeJob: ok(null),
      dismissEndedJobs: ok([]),
      getToday: vi.fn().mockResolvedValue('2026-12-27'),
      monitorWatch: vi.fn().mockResolvedValue(null),
      monitorLatest: vi.fn().mockResolvedValue([]),
      monitorInfo: vi.fn().mockResolvedValue(null),
    },
  }
})

// Rust's side of the window: whether it is shown, and its focus event.
const win = vi.hoisted(() => ({
  visible: true as boolean | Error,
  minimized: false,
  onFocus: vi.fn<() => void>(),
  onResize: vi.fn<() => void>(),
}))
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    isVisible: () =>
      win.visible instanceof Error
        ? Promise.reject(win.visible)
        : Promise.resolve(win.visible),
    isMinimized: () => Promise.resolve(win.minimized),
    onResized: (handler: () => void) => {
      win.onResize.mockImplementation(handler)
      return Promise.resolve(() => undefined)
    },
    onFocusChanged: (handler: () => void) => {
      win.onFocus.mockImplementation(handler)
      return Promise.resolve(() => undefined)
    },
  }),
}))

const old: JobRecord = {
  id: 4,
  target: { kind: 'ssh', host: 'lab' },
  pid: 40,
  name: 'old.py',
  gpus: [3],
  startedAt: 0,
  lastSeenAt: 3_600_000,
  endedAt: 3_660_000,
  date: '1970-01-01',
  aim: '',
  result: '',
  outcome: null,
  link: '',
  idea: null,
}

const gpu = (index: number, user: string | null, mine = false) =>
  ({
    index,
    uuid: `GPU-${index}`,
    name: 'NVIDIA A100',
    usage: user ? 90 : 0,
    memoryUsed: 0,
    memoryTotal: 1024 ** 3,
    temperature: 40,
    processes: user
      ? [
          {
            pid: index + 1,
            user,
            gpuMemory: 1024 ** 2,
            runningSecs: 60,
            mine,
            name: mine ? 'train.py' : '',
            job: mine ? 1 : 0,
          },
        ]
      : [],
  }) as unknown as GpuSample

const sample = (atMs: number) =>
  ({
    atMs,
    cpu: { usage: 1, cores: [], frequencyMhz: 0 },
    memory: { used: 0, total: 1, swapUsed: 0, swapTotal: 0 },
    gpus: [gpu(0, 'me', true), gpu(1, 'root'), gpu(2, null)],
    disk: { read: 0, written: 0 },
    drives: [],
    error: null,
  }) as Sample

const show = (atMs: number) =>
  useMonitorStore.setState({
    history: { 'ssh:lab': [sample(atMs)] },
    errors: {},
    lastSeen: {},
  })

describe('MonitorPage', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    useJobStore.setState({ landOn: null, pastOpen: false })
    const jobs = { status: 'ok' as const, data: [old] }
    vi.mocked(commands.listEndedJobs).mockResolvedValue(jobs)
    vi.mocked(commands.listPastJobs).mockResolvedValue(jobs)
    show(Date.now())
  })

  it('opens on Jobs and remembers the other view', async () => {
    const { unmount } = render(<MonitorPage />)
    expect(await screen.findByText('train.py')).toBeInTheDocument()
    expect(screen.getByText('A100, 1.0 GB free')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('radio', { name: 'Machines' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Machines'
    )
    unmount()
    render(<MonitorPage />)
    expect(screen.getByRole('radio', { name: 'Machines' })).toBeChecked()
  })

  it('comes back from a machine to the view it was opened from', async () => {
    render(<MonitorPage />)
    fireEvent.click(await screen.findByText('train.py'))
    fireEvent.click(screen.getByRole('button', { name: 'All machines' }))
    expect(screen.getByRole('radio', { name: 'Jobs' })).toBeChecked()
  })

  it('does not call a card free on an old reading', async () => {
    show(Date.now() - 60_000)
    render(<MonitorPage />)
    expect(await screen.findByText('Connecting')).toBeInTheDocument()
    expect(screen.getByText('No GPU is free.')).toBeInTheDocument()
  })

  it('takes another name as the user', async () => {
    render(<MonitorPage />)
    const root = await screen.findByRole('button', { name: /^root/ })
    fireEvent.click(root)
    expect(root).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'root is also me' }))
    await waitFor(() =>
      expect(commands.setMyName).toHaveBeenCalledWith('root', true)
    )
    expect(await screen.findByText('root, PID 2')).toBeInTheDocument()
  })

  it('switches alerts on for a machine', async () => {
    const user = userEvent.setup()
    render(<MonitorPage />)
    await user.click(await screen.findByRole('button', { name: 'Alerts off' }))
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'lab' }))
    expect(commands.setMachineAlerts).toHaveBeenCalledWith(
      { kind: 'ssh', host: 'lab' },
      true
    )
    expect(await screen.findByText('Alerts on for 1 machine')).toBeVisible()
  })

  it('keeps an ended job until it is cleared', async () => {
    render(<MonitorPage />)
    expect(await screen.findByText('Ran 1h 01m')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear old.py' }))
    await waitFor(() =>
      expect(screen.queryByText('old.py')).not.toBeInTheDocument()
    )
    expect(commands.dismissEndedJobs).toHaveBeenCalledWith([4])
  })

  it('keeps the answer to an ended job and clears it', async () => {
    const user = userEvent.setup()
    render(<MonitorPage />)
    const line = await screen.findByPlaceholderText('What did it show?')
    await user.click(screen.getByRole('button', { name: 'Worked' }))
    expect(commands.changeJob).toHaveBeenCalledWith(4, { outcome: 'Worked' })
    expect(line).toHaveFocus() // Enter still finishes
    await user.type(line, 'EMA helps{Enter}')
    await waitFor(() =>
      expect(commands.dismissEndedJobs).toHaveBeenCalledWith([4])
    )
    expect(commands.changeJob).toHaveBeenCalledWith(4, { result: 'EMA helps' })
    expect(screen.queryByText('old.py')).not.toBeInTheDocument()
  })

  it('does not take Enter on an empty line for an answer', async () => {
    const user = userEvent.setup()
    render(<MonitorPage />)
    const line = await screen.findByPlaceholderText('What did it show?')
    await user.type(line, '{Enter}')
    expect(commands.dismissEndedJobs).not.toHaveBeenCalled()
  })

  it('keeps the answer when it could not be saved', async () => {
    vi.mocked(commands.changeJob).mockRejectedValueOnce(new Error('locked'))
    const user = userEvent.setup()
    render(<MonitorPage />)
    const line = await screen.findByPlaceholderText('What did it show?')
    await user.type(line, 'EMA helps{Enter}')
    await waitFor(() => expect(commands.changeJob).toHaveBeenCalledOnce())
    expect(commands.dismissEndedJobs).not.toHaveBeenCalled()
    fireEvent.blur(line)
    await waitFor(() => expect(commands.changeJob).toHaveBeenCalledTimes(2))
    expect(line).toHaveValue('EMA helps')
  })

  it('connects an ended job to an idea', async () => {
    const user = userEvent.setup()
    render(<MonitorPage />)
    await user.click(
      await screen.findByRole('button', { name: 'Connect an idea' })
    )
    await user.click(await screen.findByText('EMA teacher'))
    expect(commands.changeJob).toHaveBeenCalledWith(4, { idea: 9 })
  })

  it('takes what a running job is to test, also when it ends meanwhile', async () => {
    vi.mocked(commands.listAlertMachines).mockResolvedValueOnce({
      status: 'ok',
      data: [{ kind: 'ssh', host: 'lab' }],
    })
    vi.mocked(commands.listRunningJobs).mockResolvedValue({
      status: 'ok',
      data: [{ ...old, id: 5, pid: 1, lastSeenAt: Date.now(), endedAt: null }],
    })
    const user = userEvent.setup()
    render(<MonitorPage />)
    const aim = await screen.findByPlaceholderText('What is it testing?')
    await waitFor(() => expect(aim).toBeEnabled())
    await user.type(
      screen.getByPlaceholderText('What is it testing?'),
      'lr 3e-4'
    )
    act(() => useMonitorStore.setState({ history: {} }))
    await waitFor(() =>
      expect(commands.changeJob).toHaveBeenCalledWith(5, { aim: 'lr 3e-4' })
    )
  })

  it('offers alerts for a running job where they are off', async () => {
    render(<MonitorPage />)
    fireEvent.click(
      await screen.findByRole('button', { name: /^Turn on alerts for lab/ })
    )
    await waitFor(() =>
      expect(commands.setMachineAlerts).toHaveBeenCalledWith(
        { kind: 'ssh', host: 'lab' },
        true
      )
    )
  })

  it('goes to the line of the job a notification was about', async () => {
    localStorage.setItem('monitor-view', 'machines')
    useJobStore.setState({ landOn: 4 })
    render(<MonitorPage />)
    await waitFor(() =>
      expect(screen.getByPlaceholderText('What did it show?')).toHaveFocus()
    )
    expect(useJobStore.getState().landOn).toBeNull()
  })

  it('lists, searches and edits the past runs', async () => {
    const user = userEvent.setup()
    render(<MonitorPage />)
    await user.click(await screen.findByRole('button', { name: 'Past runs' }))
    const line = await screen.findByPlaceholderText('What did it show?')
    await user.type(line, 'it diverged{Enter}')
    expect(commands.changeJob).toHaveBeenCalledWith(4, {
      result: 'it diverged',
    })
    await user.type(screen.getByRole('searchbox'), 'ema')
    await waitFor(() =>
      expect(commands.listPastJobs).toHaveBeenLastCalledWith('ema', 100)
    )
    await user.click(screen.getByRole('button', { name: 'Jobs' }))
    expect(screen.getByText('My jobs')).toBeInTheDocument()
  })

  it('reads nothing while its window is hidden in the tray', async () => {
    win.visible = false
    render(<MonitorPage />)
    await waitFor(() =>
      expect(commands.monitorWatch).toHaveBeenLastCalledWith(false)
    )
    expect(commands.monitorWatch).not.toHaveBeenCalledWith(true)

    win.visible = true // shown from the tray, which focuses it
    win.onFocus()
    await waitFor(() =>
      expect(commands.monitorWatch).toHaveBeenLastCalledWith(true)
    )
  })

  it.each([
    ['is minimised', { visible: true, minimized: true }],
    ['does not say', { visible: new Error('no answer'), minimized: false }],
  ])('reads nothing while its window %s', async (_, state) => {
    Object.assign(win, state)
    vi.mocked(commands.monitorWatch).mockClear()
    render(<MonitorPage />)
    await waitFor(() =>
      expect(commands.monitorWatch).toHaveBeenLastCalledWith(false)
    )
    expect(commands.monitorWatch).not.toHaveBeenCalledWith(true)
    Object.assign(win, { visible: true, minimized: false })
  })

  it('reads again once restored, also without focus', async () => {
    win.minimized = true
    render(<MonitorPage />)
    await waitFor(() =>
      expect(commands.monitorWatch).toHaveBeenLastCalledWith(false)
    )
    win.minimized = false
    win.onResize()
    await waitFor(() =>
      expect(commands.monitorWatch).toHaveBeenLastCalledWith(true)
    )
  })
})
